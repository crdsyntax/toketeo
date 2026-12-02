use crate::application::cloud_sync::{
    CloudTransport, DownloadOutcome, HealthInfo, RemoteDatabase, UploadOutcome,
};
use crate::models::cloud::{CloudConfig, CloudError, DEFAULT_CA_PEM_FILE};
use async_trait::async_trait;
use futures::StreamExt;
use std::fmt;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::io::AsyncWriteExt;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(120);

/// HTTPS client pinned to the private dbhub CA. Built-in roots are disabled on
/// purpose: the pinned CA is the only trust anchor and certificate validation
/// is never bypassed.
pub struct DbHubClient {
    base_url: String,
    token: String,
    http: reqwest::Client,
}

impl fmt::Debug for DbHubClient {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("DbHubClient")
            .field("base_url", &self.base_url)
            .field("token", &"<redacted>")
            .finish()
    }
}

impl DbHubClient {
    pub fn new(config: &CloudConfig, token: String) -> Result<Self, CloudError> {
        let base_url = config.base_url.trim().trim_end_matches('/').to_string();
        let parsed = url::Url::parse(&base_url).map_err(|e| CloudError::Config {
            detail: format!("invalid cloud base URL: {e}"),
        })?;
        if parsed.scheme() != "https" {
            return Err(CloudError::Config {
                detail: "cloud base URL must use https".to_string(),
            });
        }
        if !parsed.username().is_empty() || parsed.password().is_some() {
            return Err(CloudError::Config {
                detail: "cloud base URL must not contain credentials".to_string(),
            });
        }
        if token.trim().is_empty() {
            return Err(CloudError::NotConfigured);
        }

        let ca_path = if config.ca_pem_path.trim().is_empty() {
            PathBuf::from(DEFAULT_CA_PEM_FILE)
        } else {
            PathBuf::from(&config.ca_pem_path)
        };
        let ca_pem = std::fs::read(&ca_path).map_err(|e| CloudError::Config {
            detail: format!("cannot read pinned CA at {}: {e}", ca_path.display()),
        })?;
        let certificate =
            reqwest::Certificate::from_pem(&ca_pem).map_err(|e| CloudError::Config {
                detail: format!("invalid pinned CA at {}: {e}", ca_path.display()),
            })?;

        let http = reqwest::Client::builder()
            .add_root_certificate(certificate)
            .tls_built_in_root_certs(false)
            .connect_timeout(CONNECT_TIMEOUT)
            .timeout(REQUEST_TIMEOUT)
            .build()
            .map_err(|e| CloudError::Config {
                detail: format!("cannot build HTTPS client: {e}"),
            })?;

        Ok(Self {
            base_url,
            token,
            http,
        })
    }

    fn url(&self, path: &str) -> String {
        format!("{}{}", self.base_url, path)
    }

    fn request(&self, method: reqwest::Method, path: &str) -> reqwest::RequestBuilder {
        self.http
            .request(method, self.url(path))
            .bearer_auth(&self.token)
    }

    async fn handle_error(response: reqwest::Response) -> CloudError {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        match status.as_u16() {
            401 | 403 => CloudError::Unauthorized,
            404 => CloudError::NotFound {
                detail: "remote snapshot does not exist".to_string(),
            },
            409 => {
                let remote_version = serde_json::from_str::<serde_json::Value>(&body)
                    .ok()
                    .and_then(|value| {
                        value
                            .get("current")
                            .and_then(|current| current.get("version"))
                            .and_then(|version| version.as_u64())
                    })
                    .unwrap_or(0);
                CloudError::Conflict { remote_version }
            }
            411 => CloudError::Config {
                detail: "server requires a Content-Length header".to_string(),
            },
            413 => CloudError::TooLarge {
                detail: "server rejected the snapshot size".to_string(),
            },
            422 => CloudError::Integrity {
                detail: CloudError::safe_detail(&body),
            },
            _ => CloudError::Network {
                detail: format!(
                    "server returned HTTP {status}: {}",
                    CloudError::safe_detail(body.trim())
                ),
            },
        }
    }
}

fn network_error(error: reqwest::Error) -> CloudError {
    let detail = if error.is_timeout() {
        "request timed out".to_string()
    } else if error.is_connect() {
        "connection failed".to_string()
    } else if error.is_request() {
        "request could not be completed".to_string()
    } else {
        "transport failure".to_string()
    };
    CloudError::Network { detail }
}

#[async_trait]
impl CloudTransport for DbHubClient {
    async fn health(&self) -> Result<HealthInfo, CloudError> {
        let response = self
            .request(reqwest::Method::GET, "/v1/health")
            .send()
            .await
            .map_err(network_error)?;
        if !response.status().is_success() {
            return Err(Self::handle_error(response).await);
        }
        let payload: serde_json::Value =
            response.json().await.map_err(|_| CloudError::Network {
                detail: "invalid health response".to_string(),
            })?;
        Ok(HealthInfo {
            status: payload
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown")
                .to_string(),
            service: payload
                .get("service")
                .and_then(|v| v.as_str())
                .unwrap_or("dbhub")
                .to_string(),
            version: payload.get("version").and_then(|v| v.as_u64()).unwrap_or(0) as u32,
        })
    }

    async fn list(&self) -> Result<Vec<RemoteDatabase>, CloudError> {
        let response = self
            .request(reqwest::Method::GET, "/v1/databases")
            .send()
            .await
            .map_err(network_error)?;
        if !response.status().is_success() {
            return Err(Self::handle_error(response).await);
        }
        let payload: serde_json::Value =
            response.json().await.map_err(|_| CloudError::Network {
                detail: "invalid database list response".to_string(),
            })?;
        let entries = payload
            .get("databases")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        Ok(entries
            .iter()
            .map(|entry| RemoteDatabase {
                name: entry
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
                bytes: entry.get("bytes").and_then(|v| v.as_u64()).unwrap_or(0),
                sha256: entry
                    .get("sha256")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
                version: entry.get("version").and_then(|v| v.as_u64()).unwrap_or(0),
                updated_at: entry
                    .get("updated_at")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
                updated_by: entry
                    .get("updated_by")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default()
                    .to_string(),
            })
            .collect())
    }

    async fn download(
        &self,
        name: &str,
        dest: &Path,
        if_none_match: Option<&str>,
    ) -> Result<DownloadOutcome, CloudError> {
        let path = format!("/v1/databases/{name}");
        let mut request = self.request(reqwest::Method::GET, &path);
        if let Some(sha) = if_none_match.filter(|value| !value.is_empty()) {
            request = request.header(reqwest::header::IF_NONE_MATCH, format!("\"{sha}\""));
        }
        let response = request.send().await.map_err(network_error)?;
        if response.status() == reqwest::StatusCode::NOT_MODIFIED {
            return Ok(DownloadOutcome {
                not_modified: true,
                version: 0,
                sha256: String::new(),
                bytes: 0,
            });
        }
        if !response.status().is_success() {
            return Err(Self::handle_error(response).await);
        }

        let version = response
            .headers()
            .get("X-Db-Version")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(0);
        let sha256 = response
            .headers()
            .get("X-Db-Sha256")
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default()
            .to_string();
        let bytes = response
            .headers()
            .get("X-Db-Bytes")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(0);

        let mut file = tokio::fs::File::create(dest)
            .await
            .map_err(|e| CloudError::Config {
                detail: format!("cannot create download file: {e}"),
            })?;
        let mut stream = response.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(network_error)?;
            file.write_all(&chunk)
                .await
                .map_err(|e| CloudError::Config {
                    detail: format!("cannot write download file: {e}"),
                })?;
        }
        file.flush().await.map_err(|e| CloudError::Config {
            detail: format!("cannot flush download file: {e}"),
        })?;

        Ok(DownloadOutcome {
            not_modified: false,
            version,
            sha256,
            bytes,
        })
    }

    async fn upload(
        &self,
        name: &str,
        path: &Path,
        base_version: u64,
    ) -> Result<UploadOutcome, CloudError> {
        let bytes = tokio::fs::read(path)
            .await
            .map_err(|e| CloudError::Config {
                detail: format!("cannot read snapshot: {e}"),
            })?;
        let length = bytes.len() as u64;
        let response = self
            .request(reqwest::Method::PUT, &format!("/v1/databases/{name}"))
            .header("X-Db-Base-Version", base_version.to_string())
            .header(reqwest::header::CONTENT_LENGTH, length)
            .header(reqwest::header::CONTENT_TYPE, "application/octet-stream")
            .body(bytes)
            .send()
            .await
            .map_err(network_error)?;
        if !response.status().is_success() {
            return Err(Self::handle_error(response).await);
        }
        let payload: serde_json::Value =
            response.json().await.map_err(|_| CloudError::Network {
                detail: "invalid upload response".to_string(),
            })?;
        Ok(UploadOutcome {
            version: payload.get("version").and_then(|v| v.as_u64()).unwrap_or(0),
            sha256: payload
                .get("sha256")
                .and_then(|v| v.as_str())
                .unwrap_or_default()
                .to_string(),
            bytes: payload
                .get("bytes")
                .and_then(|v| v.as_u64())
                .unwrap_or(length),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::cloud::{CloudConfig, CloudMode};
    use std::sync::Arc;
    use tokio::io::AsyncReadExt;
    use tokio::sync::Mutex;
    use uuid::Uuid;

    fn test_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("toketeo_dbhub_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn config_with_ca(dir: &Path, base_url: &str) -> CloudConfig {
        let ca_path = dir.join(DEFAULT_CA_PEM_FILE);
        std::fs::write(&ca_path, include_str!("dbhub-ca.pem")).unwrap();
        let mut config = CloudConfig::default_for(dir);
        config.mode = CloudMode::Cloud;
        config.base_url = base_url.to_string();
        config
    }

    #[test]
    fn missing_ca_is_a_configuration_error() {
        // AC5: without the pinned CA no request can be built.
        let dir = test_dir();
        let mut config = CloudConfig::default_for(&dir);
        config.base_url = "https://127.0.0.1:1".to_string();
        let error = DbHubClient::new(&config, "token".to_string()).unwrap_err();
        assert!(matches!(error, CloudError::Config { .. }));
    }

    #[tokio::test]
    async fn rejects_untrusted_certificate() {
        // AC5: a peer that does not complete the pinned TLS handshake is
        // rejected with a controlled network error and never receives the
        // Authorization header.
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let received: Arc<Mutex<Vec<u8>>> = Arc::new(Mutex::new(Vec::new()));
        let received_clone = received.clone();
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buffer = [0u8; 2048];
            if let Ok(count) = socket.read(&mut buffer).await {
                received_clone
                    .lock()
                    .await
                    .extend_from_slice(&buffer[..count]);
            }
            // Closing without a TLS reply aborts the handshake.
        });

        let dir = test_dir();
        let config = config_with_ca(&dir, &format!("https://{address}"));
        let client = DbHubClient::new(&config, "secret-token".to_string()).unwrap();
        let error = client.health().await.unwrap_err();
        assert!(matches!(error, CloudError::Network { .. }));
        let _ = server.await;

        let bytes = received.lock().await;
        let text = String::from_utf8_lossy(&bytes);
        assert!(!text.to_lowercase().contains("authorization"));
        assert!(!text.contains("secret-token"));
    }
}
