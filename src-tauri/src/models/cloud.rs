use serde::{Deserialize, Serialize};
use std::fmt;
use thiserror::Error;

pub const DEFAULT_BASE_URL: &str = "https://201.32.132.155:8443";
pub const DEFAULT_DB_NAME: &str = "toketeo.db";
pub const DEFAULT_CA_PEM_FILE: &str = "dbhub-ca.pem";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum CloudMode {
    #[default]
    Local,
    Cloud,
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EncryptedToken {
    pub nonce: String,
    pub ciphertext: String,
}

impl fmt::Debug for EncryptedToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("EncryptedToken")
            .field("nonce", &"<redacted>")
            .field("ciphertext", &"<redacted>")
            .finish()
    }
}

#[derive(Clone, Serialize, Deserialize)]
pub struct CloudConfig {
    #[serde(default)]
    pub mode: CloudMode,
    #[serde(default = "default_base_url")]
    pub base_url: String,
    #[serde(default = "default_db_name")]
    pub db_name: String,
    #[serde(default)]
    pub auto_sync: bool,
    #[serde(default)]
    pub ca_pem_path: String,
    #[serde(default)]
    pub last_version: u64,
    #[serde(default)]
    pub last_sha256: String,
    #[serde(default)]
    pub last_local_sha256: String,
    #[serde(default)]
    pub last_synced_at: String,
    #[serde(default)]
    pub token_enc: Option<EncryptedToken>,
}

fn default_base_url() -> String {
    DEFAULT_BASE_URL.to_string()
}

fn default_db_name() -> String {
    DEFAULT_DB_NAME.to_string()
}

impl CloudConfig {
    pub fn default_for(app_dir: &std::path::Path) -> Self {
        Self {
            mode: CloudMode::Local,
            base_url: default_base_url(),
            db_name: default_db_name(),
            auto_sync: false,
            ca_pem_path: app_dir
                .join(DEFAULT_CA_PEM_FILE)
                .to_string_lossy()
                .to_string(),
            last_version: 0,
            last_sha256: String::new(),
            last_local_sha256: String::new(),
            last_synced_at: String::new(),
            token_enc: None,
        }
    }

    pub fn has_token(&self) -> bool {
        self.token_enc.is_some()
    }

    pub fn view(&self) -> CloudConfigView {
        CloudConfigView {
            mode: self.mode,
            base_url: self.base_url.clone(),
            db_name: self.db_name.clone(),
            auto_sync: self.auto_sync,
            has_token: self.has_token(),
            ca_pem_path: self.ca_pem_path.clone(),
            last_version: self.last_version,
            last_sha256: self.last_sha256.clone(),
            last_synced_at: self.last_synced_at.clone(),
        }
    }
}

impl fmt::Debug for CloudConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("CloudConfig")
            .field("mode", &self.mode)
            .field("base_url", &self.base_url)
            .field("db_name", &self.db_name)
            .field("auto_sync", &self.auto_sync)
            .field("ca_pem_path", &self.ca_pem_path)
            .field("last_version", &self.last_version)
            .field("last_sha256", &self.last_sha256)
            .field("last_local_sha256", &self.last_local_sha256)
            .field("last_synced_at", &self.last_synced_at)
            .field("token_enc", &self.token_enc.as_ref().map(|_| "<redacted>"))
            .finish()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudConfigView {
    pub mode: CloudMode,
    pub base_url: String,
    pub db_name: String,
    pub auto_sync: bool,
    pub has_token: bool,
    pub ca_pem_path: String,
    pub last_version: u64,
    pub last_sha256: String,
    pub last_synced_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudConfigUpdate {
    pub mode: CloudMode,
    #[serde(default)]
    pub base_url: Option<String>,
    #[serde(default)]
    pub db_name: Option<String>,
    #[serde(default)]
    pub auto_sync: Option<bool>,
    #[serde(default)]
    pub ca_pem_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudStatusView {
    pub mode: CloudMode,
    pub local_version: u64,
    pub remote_version: Option<u64>,
    pub local_sha256: String,
    pub remote_sha256: String,
    pub last_synced_at: String,
    pub pending_changes: bool,
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudTestView {
    pub ok: bool,
    pub service: String,
    pub remote_version: Option<u64>,
    pub latency_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudPushView {
    pub version: u64,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudPullView {
    pub version: u64,
    pub sha256: String,
    pub backup_path: String,
}

#[derive(Debug, Error, Serialize)]
pub enum CloudError {
    #[error("cloud mode is not configured")]
    NotConfigured,
    #[error("cloud authentication failed")]
    Unauthorized,
    #[error("conflict: remote version is {remote_version}")]
    Conflict { remote_version: u64 },
    #[error("local database changed since the last successful sync")]
    LocalChanges,
    #[error("integrity check failed: {detail}")]
    Integrity { detail: String },
    #[error("network error: {detail}")]
    Network { detail: String },
    #[error("configuration error: {detail}")]
    Config { detail: String },
    #[error("cloud operation busy: the local database has active connections")]
    Busy,
    #[error("remote database not found: {detail}")]
    NotFound { detail: String },
    #[error("snapshot too large: {detail}")]
    TooLarge { detail: String },
}

impl CloudError {
    pub fn safe_detail(value: &str) -> String {
        value.replace(['\n', '\r'], " ")
    }
}
