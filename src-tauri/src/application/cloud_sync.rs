use crate::infrastructure::cloud_config;
use crate::infrastructure::dbhub_client::DbHubClient;
use crate::models::cloud::{
    CloudConfig, CloudConfigUpdate, CloudConfigView, CloudError, CloudMode, CloudPullView,
    CloudPushView, CloudStatusView, CloudTestView, DEFAULT_CA_PEM_FILE,
};
use crate::storage::Storage;
use async_trait::async_trait;
use sha2::{Digest, Sha256};
use sqlx::sqlite::{SqliteConnectOptions, SqliteConnection};
use sqlx::Connection;
use std::fmt::Write as _;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::RwLock;
use uuid::Uuid;

pub const AUTO_PUSH_DEBOUNCE: Duration = Duration::from_secs(5);
pub const STARTUP_PULL_TIMEOUT: Duration = Duration::from_secs(15);
pub const MAX_SNAPSHOT_BYTES: u64 = 512 * 1024 * 1024;

const LOCAL_DB_FILE: &str = "toketeo.db";
const SQLITE_HEADER: &[u8] = b"SQLite format 3\0";

#[derive(Debug, Clone)]
pub struct RemoteDatabase {
    pub name: String,
    pub bytes: u64,
    pub sha256: String,
    pub version: u64,
    pub updated_at: String,
    pub updated_by: String,
}

#[derive(Debug, Clone)]
pub struct HealthInfo {
    pub status: String,
    pub service: String,
    pub version: u32,
}

#[derive(Debug, Clone)]
pub struct DownloadOutcome {
    pub not_modified: bool,
    pub version: u64,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone)]
pub struct UploadOutcome {
    pub version: u64,
    pub sha256: String,
    pub bytes: u64,
}

/// Transport contract used by the application layer. The production
/// implementation is `DbHubClient`; tests inject a local fake.
#[async_trait]
pub trait CloudTransport: Send + Sync {
    async fn health(&self) -> Result<HealthInfo, CloudError>;
    async fn list(&self) -> Result<Vec<RemoteDatabase>, CloudError>;
    async fn download(
        &self,
        name: &str,
        dest: &Path,
        if_none_match: Option<&str>,
    ) -> Result<DownloadOutcome, CloudError>;
    async fn upload(
        &self,
        name: &str,
        path: &Path,
        base_version: u64,
    ) -> Result<UploadOutcome, CloudError>;
}

#[derive(Debug, Clone)]
struct RemoteState {
    version: u64,
    sha256: String,
}

#[derive(Clone)]
pub struct CloudSync {
    app_dir: PathBuf,
    config: Arc<RwLock<CloudConfig>>,
    last_error: Arc<RwLock<Option<String>>>,
    remote: Arc<RwLock<Option<RemoteState>>>,
    debounce_generation: Arc<AtomicU64>,
    transport: Option<Arc<dyn CloudTransport>>,
}

struct Snapshot {
    path: PathBuf,
    bytes: u64,
}

impl CloudSync {
    pub(crate) fn new(
        app_dir: PathBuf,
        config: CloudConfig,
        transport: Option<Arc<dyn CloudTransport>>,
    ) -> Self {
        Self {
            app_dir,
            config: Arc::new(RwLock::new(config)),
            last_error: Arc::new(RwLock::new(None)),
            remote: Arc::new(RwLock::new(None)),
            debounce_generation: Arc::new(AtomicU64::new(0)),
            transport,
        }
    }

    /// Loads cloud.json before the database is opened, imports a provisioned
    /// token and, when enabled, performs the startup pull. Failures are stored
    /// in the status and never abort application startup (R10).
    pub async fn bootstrap(app_dir: PathBuf) -> Self {
        Self::bootstrap_with(app_dir, None).await
    }

    pub(crate) async fn bootstrap_with(
        app_dir: PathBuf,
        transport: Option<Arc<dyn CloudTransport>>,
    ) -> Self {
        if let Err(error) = cloud_config::ensure_defaults(&app_dir) {
            tracing::warn!("Cloud defaults: {error}");
        }
        match cloud_config::import_provisioned_token(&app_dir) {
            Ok(true) => tracing::info!("Cloud token imported from cloud.token"),
            Ok(false) => {}
            Err(error) => tracing::warn!("Cloud token provisioning failed: {error}"),
        }

        let config = cloud_config::load_or_default(&app_dir);
        let sync = Self::new(app_dir, config, transport);

        let (mode, auto_sync) = {
            let config = sync.config.read().await;
            (config.mode, config.auto_sync)
        };
        if mode == CloudMode::Cloud && auto_sync {
            match tokio::time::timeout(STARTUP_PULL_TIMEOUT, sync.pull(false, None)).await {
                Ok(Ok(pull)) => tracing::info!(
                    "Cloud startup pull completed: version={} sha256={}",
                    pull.version,
                    pull.sha256
                ),
                Ok(Err(error)) => {
                    tracing::warn!("Cloud startup pull failed: {error}");
                    sync.record_error(&error).await;
                }
                Err(_) => {
                    let error = CloudError::Network {
                        detail: "startup pull timed out".to_string(),
                    };
                    tracing::warn!("Cloud startup pull failed: {error}");
                    sync.record_error(&error).await;
                }
            }
        }
        sync
    }

    fn db_path(&self) -> PathBuf {
        self.app_dir.join(LOCAL_DB_FILE)
    }

    async fn transport(&self) -> Result<Arc<dyn CloudTransport>, CloudError> {
        let config = self.config.read().await.clone();
        if config.mode != CloudMode::Cloud {
            return Err(CloudError::NotConfigured);
        }
        if let Some(transport) = &self.transport {
            return Ok(Arc::clone(transport));
        }
        let encrypted = config.token_enc.as_ref().ok_or(CloudError::NotConfigured)?;
        let token = cloud_config::decrypt_token(&self.app_dir, encrypted)?;
        Ok(Arc::new(DbHubClient::new(&config, token)?))
    }

    async fn record_error(&self, error: &CloudError) {
        *self.last_error.write().await = Some(CloudError::safe_detail(&error.to_string()));
    }

    async fn clear_error(&self) {
        *self.last_error.write().await = None;
    }

    async fn set_remote(&self, version: u64, sha256: String) {
        *self.remote.write().await = Some(RemoteState { version, sha256 });
    }

    pub async fn config_view(&self) -> CloudConfigView {
        self.config.read().await.view()
    }

    pub async fn update_config(
        &self,
        update: CloudConfigUpdate,
        token: Option<String>,
        clear_token: bool,
    ) -> Result<CloudConfigView, CloudError> {
        let mut config = self.config.read().await.clone();
        config.mode = update.mode;

        if let Some(base_url) = update.base_url {
            let base_url = base_url.trim().trim_end_matches('/').to_string();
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
            config.base_url = base_url;
        }

        if let Some(db_name) = update.db_name {
            let db_name = db_name.trim().to_string();
            validate_db_name(&db_name)?;
            config.db_name = db_name;
        }

        if let Some(auto_sync) = update.auto_sync {
            config.auto_sync = auto_sync;
        }

        if let Some(ca_pem_path) = update.ca_pem_path {
            if !ca_pem_path.trim().is_empty() {
                config.ca_pem_path = ca_pem_path.trim().to_string();
            }
        }
        if config.ca_pem_path.trim().is_empty() {
            config.ca_pem_path = self
                .app_dir
                .join(DEFAULT_CA_PEM_FILE)
                .to_string_lossy()
                .to_string();
        }

        if clear_token {
            config.token_enc = None;
        } else if let Some(token) = token.filter(|value| !value.trim().is_empty()) {
            config.token_enc = Some(cloud_config::encrypt_token(&self.app_dir, token.trim())?);
        }

        cloud_config::save_config(&self.app_dir, &config)?;
        let view = config.view();
        *self.config.write().await = config;
        Ok(view)
    }

    pub async fn status(&self) -> CloudStatusView {
        let config = self.config.read().await.clone();
        let local_sha256 = self.current_local_sha256().await.unwrap_or_default();
        let last_local_sha256 = if config.last_local_sha256.is_empty() {
            config.last_sha256.as_str()
        } else {
            config.last_local_sha256.as_str()
        };
        let pending_changes = config.mode == CloudMode::Cloud
            && !local_sha256.is_empty()
            && local_sha256 != last_local_sha256;
        let remote = self.remote.read().await.clone();
        CloudStatusView {
            mode: config.mode,
            local_version: config.last_version,
            remote_version: remote.as_ref().map(|state| state.version),
            local_sha256,
            remote_sha256: remote
                .map(|state| state.sha256)
                .unwrap_or_else(|| config.last_sha256.clone()),
            last_synced_at: config.last_synced_at,
            pending_changes,
            last_error: self.last_error.read().await.clone(),
        }
    }

    pub async fn test(&self) -> Result<CloudTestView, CloudError> {
        let transport = self.transport().await?;
        let started = Instant::now();
        let result = async {
            let health = transport.health().await?;
            if health.status != "ok" {
                return Err(CloudError::Network {
                    detail: "health endpoint is not ok".to_string(),
                });
            }
            let config = self.config.read().await.clone();
            let databases = transport.list().await?;
            let remote_version = databases
                .iter()
                .find(|entry| entry.name == config.db_name)
                .map(|entry| {
                    let sha256 = entry.sha256.clone();
                    (entry.version, sha256)
                });
            if let Some((version, sha256)) = &remote_version {
                self.set_remote(*version, sha256.clone()).await;
            }
            Ok(CloudTestView {
                ok: true,
                service: health.service,
                remote_version: remote_version.map(|(version, _)| version),
                latency_ms: started.elapsed().as_millis() as u64,
            })
        }
        .await;

        match result {
            Ok(view) => {
                self.clear_error().await;
                Ok(view)
            }
            Err(error) => {
                self.record_error(&error).await;
                Err(error)
            }
        }
    }

    pub async fn push(&self, force: bool) -> Result<CloudPushView, CloudError> {
        let result = self.push_inner(force).await;
        match &result {
            Ok(view) => {
                tracing::info!(
                    "Cloud push completed: version={} bytes={}",
                    view.version,
                    view.bytes
                );
                self.clear_error().await;
            }
            Err(error) => {
                tracing::warn!("Cloud push failed: {error}");
                self.record_error(error).await;
            }
        }
        result
    }

    async fn push_inner(&self, force: bool) -> Result<CloudPushView, CloudError> {
        let transport = self.transport().await?;
        let config = self.config.read().await.clone();

        let snapshot = self.create_snapshot().await?;
        if snapshot.bytes > MAX_SNAPSHOT_BYTES {
            let _ = std::fs::remove_file(&snapshot.path);
            return Err(CloudError::TooLarge {
                detail: format!("snapshot is {} bytes", snapshot.bytes),
            });
        }

        let base_version = if force {
            let databases = transport.list().await?;
            databases
                .iter()
                .find(|entry| entry.name == config.db_name)
                .map(|entry| entry.version)
                .unwrap_or(config.last_version)
        } else {
            config.last_version
        };

        let upload = transport
            .upload(&config.db_name, &snapshot.path, base_version)
            .await;
        let _ = std::fs::remove_file(&snapshot.path);
        let outcome = upload?;

        self.persist_sync(outcome.version, &outcome.sha256).await?;
        self.set_remote(outcome.version, outcome.sha256.clone())
            .await;

        Ok(CloudPushView {
            version: outcome.version,
            sha256: outcome.sha256,
            bytes: outcome.bytes,
        })
    }

    pub async fn pull(
        &self,
        force: bool,
        storage: Option<&Storage>,
    ) -> Result<CloudPullView, CloudError> {
        let result = self.pull_inner(force, storage).await;
        match &result {
            Ok(view) => {
                tracing::info!(
                    "Cloud pull completed: version={} backup={}",
                    view.version,
                    view.backup_path
                );
                self.clear_error().await;
            }
            Err(error) => {
                tracing::warn!("Cloud pull failed: {error}");
                self.record_error(error).await;
            }
        }
        result
    }

    async fn pull_inner(
        &self,
        force: bool,
        storage: Option<&Storage>,
    ) -> Result<CloudPullView, CloudError> {
        let transport = self.transport().await?;

        if let Some(storage) = storage {
            if storage.active_connections() > 0 {
                return Err(CloudError::Busy);
            }
            storage.checkpoint().await.map_err(|e| CloudError::Config {
                detail: format!("cannot checkpoint local database: {e}"),
            })?;
        }

        let config = self.config.read().await.clone();
        let db_path = self.db_path();
        let last_local_sha256 = if config.last_local_sha256.is_empty() {
            config.last_sha256.as_str()
        } else {
            config.last_local_sha256.as_str()
        };
        if !force && !last_local_sha256.is_empty() && db_path.exists() {
            if let Some(current) = self.current_local_sha256().await {
                if current != last_local_sha256 {
                    return Err(CloudError::LocalChanges);
                }
            }
        }

        let download_path = self
            .app_dir
            .join(format!(".cloud-download-{}.db", Uuid::new_v4()));
        let if_none_match = if !db_path.exists() || config.last_sha256.is_empty() {
            None
        } else {
            Some(config.last_sha256.as_str())
        };
        let download = transport
            .download(&config.db_name, &download_path, if_none_match)
            .await;
        let download = match download {
            Ok(download) => download,
            Err(error) => {
                let _ = std::fs::remove_file(&download_path);
                return Err(error);
            }
        };

        if download.not_modified {
            self.persist_sync(config.last_version, &config.last_sha256)
                .await?;
            return Ok(CloudPullView {
                version: config.last_version,
                sha256: config.last_sha256,
                backup_path: String::new(),
            });
        }

        let verified = async {
            verify_sqlite(&download_path).await?;
            let sha256 = sha256_file(&download_path).map_err(|e| CloudError::Config {
                detail: format!("cannot hash downloaded snapshot: {e}"),
            })?;
            if !download.sha256.is_empty() && download.sha256 != sha256 {
                return Err(CloudError::Integrity {
                    detail: "downloaded snapshot sha256 does not match the server header"
                        .to_string(),
                });
            }
            if download.bytes != 0 {
                let size = std::fs::metadata(&download_path)
                    .map(|meta| meta.len())
                    .unwrap_or_default();
                if size != download.bytes {
                    return Err(CloudError::Integrity {
                        detail: "downloaded snapshot size does not match the server header"
                            .to_string(),
                    });
                }
            }
            Ok(sha256)
        }
        .await;
        let sha256 = match verified {
            Ok(sha256) => sha256,
            Err(error) => {
                let _ = std::fs::remove_file(&download_path);
                return Err(error);
            }
        };

        let db_path = self.db_path();
        let backup_path = self.app_dir.join(format!(
            "toketeo.db.pre-pull-{}",
            chrono::Utc::now().timestamp()
        ));
        let mut moved_local = false;
        if db_path.exists() {
            std::fs::rename(&db_path, &backup_path).map_err(|e| CloudError::Config {
                detail: format!("cannot create pre-pull backup: {e}"),
            })?;
            moved_local = true;
            remove_sidecars(&db_path);
        }

        if let Err(error) = std::fs::rename(&download_path, &db_path) {
            if moved_local {
                let _ = std::fs::rename(&backup_path, &db_path);
            }
            let _ = std::fs::remove_file(&download_path);
            return Err(CloudError::Config {
                detail: format!("cannot install downloaded snapshot: {error}"),
            });
        }
        remove_sidecars(&db_path);

        let version = if download.version == 0 {
            config.last_version
        } else {
            download.version
        };
        self.persist_sync(version, &sha256).await?;
        self.set_remote(version, sha256.clone()).await;

        Ok(CloudPullView {
            version,
            sha256,
            backup_path: backup_path.to_string_lossy().to_string(),
        })
    }

    /// Coalesced automatic push after a local write. The last write wins and
    /// the snapshot is always the full database.
    pub fn note_local_write(&self) {
        let this = self.clone();
        tokio::spawn(async move {
            let enabled = {
                let config = this.config.read().await;
                config.mode == CloudMode::Cloud && config.auto_sync
            };
            if !enabled {
                return;
            }
            let generation = this.debounce_generation.fetch_add(1, Ordering::SeqCst) + 1;
            tokio::time::sleep(AUTO_PUSH_DEBOUNCE).await;
            if this.debounce_generation.load(Ordering::SeqCst) != generation {
                return;
            }
            let _ = this.push(false).await;
        });
    }

    async fn persist_sync(&self, version: u64, sha256: &str) -> Result<(), CloudError> {
        let local_sha256 = self.current_local_sha256().await;
        let mut config = self.config.write().await;
        config.last_version = version;
        config.last_sha256 = sha256.to_string();
        if let Some(local_sha256) = local_sha256 {
            config.last_local_sha256 = local_sha256;
        }
        config.last_synced_at = chrono::Utc::now().to_rfc3339();
        let snapshot = config.clone();
        drop(config);
        cloud_config::save_config(&self.app_dir, &snapshot)
    }

    async fn create_snapshot(&self) -> Result<Snapshot, CloudError> {
        let db_path = self.db_path();
        if !db_path.exists() {
            return Err(CloudError::Config {
                detail: "local database does not exist".to_string(),
            });
        }
        let path = self
            .app_dir
            .join(format!(".cloud-snapshot-{}.db", Uuid::new_v4()));
        vacuum_into(&db_path, &path).await?;
        let bytes = std::fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0);
        Ok(Snapshot { path, bytes })
    }

    async fn current_local_sha256(&self) -> Option<String> {
        let db_path = self.db_path();
        if !db_path.exists() {
            return None;
        }
        checkpoint_file(&db_path).await;
        sha256_file(&db_path).ok()
    }
}

/// Flushes the WAL into the main file of a database that is not held by the
/// pool (startup/status paths), so the file hash is stable.
async fn checkpoint_file(db_path: &Path) {
    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(false)
        .busy_timeout(Duration::from_secs(5));
    if let Ok(mut connection) = SqliteConnection::connect_with(&options).await {
        let _ = sqlx::query("PRAGMA wal_checkpoint(TRUNCATE)")
            .execute(&mut connection)
            .await;
        let _ = connection.close().await;
    }
}

fn validate_db_name(name: &str) -> Result<(), CloudError> {
    let valid = !name.is_empty()
        && name.len() <= 64
        && !name.contains("..")
        && name.chars().enumerate().all(|(index, ch)| {
            (ch.is_ascii_lowercase() || ch.is_ascii_digit() || matches!(ch, '.' | '_' | '-'))
                && (index != 0 || ch.is_ascii_alphanumeric())
        });
    if valid {
        Ok(())
    } else {
        Err(CloudError::Config {
            detail: "invalid database name".to_string(),
        })
    }
}

fn remove_sidecars(db_path: &Path) {
    for suffix in ["-wal", "-shm"] {
        let path = PathBuf::from(format!("{}{suffix}", db_path.to_string_lossy()));
        let _ = std::fs::remove_file(path);
    }
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(digest.len() * 2);
    for byte in digest {
        let _ = write!(out, "{byte:02x}");
    }
    out
}

pub fn sha256_file(path: &Path) -> std::io::Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    let digest = hasher.finalize();
    let mut out = String::with_capacity(digest.len() * 2);
    for byte in digest {
        let _ = write!(out, "{byte:02x}");
    }
    Ok(out)
}

async fn vacuum_into(db_path: &Path, destination: &Path) -> Result<(), CloudError> {
    let _ = std::fs::remove_file(destination);
    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(false)
        .busy_timeout(Duration::from_secs(5));
    let mut connection = SqliteConnection::connect_with(&options)
        .await
        .map_err(|e| CloudError::Config {
            detail: format!("cannot open local database: {e}"),
        })?;
    let destination = destination.to_string_lossy().to_string();
    let result = sqlx::query("VACUUM INTO ?")
        .bind(destination)
        .execute(&mut connection)
        .await;
    let _ = connection.close().await;
    result.map(|_| ()).map_err(|e| CloudError::Config {
        detail: format!("cannot create local snapshot: {e}"),
    })
}

async fn verify_sqlite(path: &Path) -> Result<(), CloudError> {
    let mut header = [0u8; 16];
    {
        let mut file = tokio::fs::File::open(path)
            .await
            .map_err(|e| CloudError::Integrity {
                detail: format!("cannot open downloaded snapshot: {e}"),
            })?;
        use tokio::io::AsyncReadExt;
        file.read_exact(&mut header)
            .await
            .map_err(|_| CloudError::Integrity {
                detail: "downloaded snapshot is truncated".to_string(),
            })?;
    }
    if header != SQLITE_HEADER {
        return Err(CloudError::Integrity {
            detail: "downloaded snapshot is not a SQLite database".to_string(),
        });
    }

    let options = SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .immutable(true);
    let mut connection = SqliteConnection::connect_with(&options)
        .await
        .map_err(|e| CloudError::Integrity {
            detail: format!("cannot open downloaded snapshot: {e}"),
        })?;
    let check: String = sqlx::query_scalar("PRAGMA quick_check")
        .fetch_one(&mut connection)
        .await
        .map_err(|e| CloudError::Integrity {
            detail: format!("quick_check failed: {e}"),
        })?;
    let _ = connection.close().await;
    if check != "ok" {
        return Err(CloudError::Integrity {
            detail: format!("quick_check: {check}"),
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::cloud::{CloudConfig, CloudMode};
    use std::sync::atomic::AtomicU64;

    fn test_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("toketeo_cloud_sync_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    async fn create_db(path: &Path, marker: &str) {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
        sqlx::query("CREATE TABLE IF NOT EXISTS t (v TEXT NOT NULL)")
            .execute(&mut connection)
            .await
            .unwrap();
        sqlx::query("INSERT INTO t (v) VALUES (?)")
            .bind(marker)
            .execute(&mut connection)
            .await
            .unwrap();
        connection.close().await.unwrap();
    }

    async fn append_row(path: &Path, marker: &str) {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        let mut connection = SqliteConnection::connect_with(&options).await.unwrap();
        sqlx::query("INSERT INTO t (v) VALUES (?)")
            .bind(marker)
            .execute(&mut connection)
            .await
            .unwrap();
        connection.close().await.unwrap();
    }

    #[derive(Default)]
    struct MockState {
        remote: Option<Vec<u8>>,
        version: u64,
        sha256: String,
        uploads: u64,
        fail_network: bool,
    }

    struct MockTransport {
        state: tokio::sync::Mutex<MockState>,
        calls: AtomicU64,
    }

    impl MockTransport {
        fn new() -> Self {
            Self {
                state: tokio::sync::Mutex::new(MockState::default()),
                calls: AtomicU64::new(0),
            }
        }

        async fn set_remote(&self, bytes: Vec<u8>, version: u64) {
            let mut state = self.state.lock().await;
            state.sha256 = sha256_hex(&bytes);
            state.remote = Some(bytes);
            state.version = version;
        }

        fn calls(&self) -> u64 {
            self.calls.load(Ordering::SeqCst)
        }
    }

    #[async_trait]
    impl CloudTransport for MockTransport {
        async fn health(&self) -> Result<HealthInfo, CloudError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            let state = self.state.lock().await;
            if state.fail_network {
                return Err(CloudError::Network {
                    detail: "offline".to_string(),
                });
            }
            Ok(HealthInfo {
                status: "ok".to_string(),
                service: "dbhub".to_string(),
                version: 1,
            })
        }

        async fn list(&self) -> Result<Vec<RemoteDatabase>, CloudError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            let state = self.state.lock().await;
            if state.fail_network {
                return Err(CloudError::Network {
                    detail: "offline".to_string(),
                });
            }
            Ok(vec![RemoteDatabase {
                name: "toketeo.db".to_string(),
                bytes: state
                    .remote
                    .as_ref()
                    .map(|bytes| bytes.len() as u64)
                    .unwrap_or(0),
                sha256: state.sha256.clone(),
                version: state.version,
                updated_at: String::new(),
                updated_by: "test".to_string(),
            }])
        }

        async fn download(
            &self,
            _name: &str,
            dest: &Path,
            if_none_match: Option<&str>,
        ) -> Result<DownloadOutcome, CloudError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            let state = self.state.lock().await;
            if state.fail_network {
                return Err(CloudError::Network {
                    detail: "offline".to_string(),
                });
            }
            let Some(bytes) = state.remote.clone() else {
                return Err(CloudError::NotFound {
                    detail: "missing".to_string(),
                });
            };
            if if_none_match == Some(state.sha256.as_str()) {
                return Ok(DownloadOutcome {
                    not_modified: true,
                    version: state.version,
                    sha256: state.sha256.clone(),
                    bytes: 0,
                });
            }
            std::fs::write(dest, &bytes).map_err(|e| CloudError::Config {
                detail: e.to_string(),
            })?;
            Ok(DownloadOutcome {
                not_modified: false,
                version: state.version,
                sha256: state.sha256.clone(),
                bytes: bytes.len() as u64,
            })
        }

        async fn upload(
            &self,
            _name: &str,
            path: &Path,
            base_version: u64,
        ) -> Result<UploadOutcome, CloudError> {
            self.calls.fetch_add(1, Ordering::SeqCst);
            let mut state = self.state.lock().await;
            if state.fail_network {
                return Err(CloudError::Network {
                    detail: "offline".to_string(),
                });
            }
            if base_version != state.version {
                return Err(CloudError::Conflict {
                    remote_version: state.version,
                });
            }
            let bytes = std::fs::read(path).map_err(|e| CloudError::Config {
                detail: e.to_string(),
            })?;
            state.version += 1;
            state.sha256 = sha256_hex(&bytes);
            state.remote = Some(bytes.clone());
            state.uploads += 1;
            Ok(UploadOutcome {
                version: state.version,
                sha256: state.sha256.clone(),
                bytes: bytes.len() as u64,
            })
        }
    }

    async fn test_sync() -> (CloudSync, Arc<MockTransport>, PathBuf) {
        let dir = test_dir();
        create_db(&dir.join(LOCAL_DB_FILE), "local").await;
        let transport = Arc::new(MockTransport::new());
        let mut config = CloudConfig::default_for(&dir);
        config.mode = CloudMode::Cloud;
        config.base_url = "https://127.0.0.1:1".to_string();
        config.db_name = "toketeo.db".to_string();
        let sync = CloudSync::new(dir.clone(), config, Some(transport.clone()));
        (sync, transport, dir)
    }

    #[tokio::test]
    async fn local_mode_makes_no_requests() {
        // AC1: in local mode every cloud operation is rejected locally and the
        // transport is never invoked, even with an unreachable base URL.
        let dir = test_dir();
        create_db(&dir.join(LOCAL_DB_FILE), "local").await;
        let transport = Arc::new(MockTransport::new());
        let mut config = CloudConfig::default_for(&dir);
        config.mode = CloudMode::Local;
        config.base_url = "https://127.0.0.1:1".to_string();
        let sync = CloudSync::new(dir, config, Some(transport.clone()));

        assert!(matches!(
            sync.test().await.unwrap_err(),
            CloudError::NotConfigured
        ));
        assert!(matches!(
            sync.push(false).await.unwrap_err(),
            CloudError::NotConfigured
        ));
        assert!(matches!(
            sync.pull(false, None).await.unwrap_err(),
            CloudError::NotConfigured
        ));
        let status = sync.status().await;
        assert_eq!(status.mode, CloudMode::Local);
        assert!(!status.pending_changes);
        assert_eq!(transport.calls(), 0);
    }

    #[tokio::test]
    async fn push_then_pull_roundtrip() {
        // AC6: push increments the remote version and pull restores the exact
        // sha256 that was pushed.
        let (sync, _transport, dir) = test_sync().await;
        let pushed = sync.push(false).await.unwrap();
        assert_eq!(pushed.version, 1);
        let pushed_again = sync.push(false).await.unwrap();
        assert_eq!(pushed_again.version, 2);

        std::fs::remove_file(dir.join(LOCAL_DB_FILE)).unwrap();
        let pulled = sync.pull(false, None).await.unwrap();
        assert_eq!(pulled.sha256, pushed_again.sha256);
        assert_eq!(
            sha256_file(&dir.join(LOCAL_DB_FILE)).unwrap(),
            pushed_again.sha256
        );
    }

    #[tokio::test]
    async fn stale_push_reports_conflict() {
        // AC7: a stale base version is surfaced as a conflict and the remote
        // snapshot is left untouched.
        let (sync, transport, _dir) = test_sync().await;
        sync.push(false).await.unwrap();
        let remote_sha = {
            let mut state = transport.state.lock().await;
            state.version = 5;
            state.sha256.clone()
        };

        let error = sync.push(false).await.unwrap_err();
        match error {
            CloudError::Conflict { remote_version } => assert_eq!(remote_version, 5),
            other => panic!("expected conflict, got {other:?}"),
        }
        let state = transport.state.lock().await;
        assert_eq!(state.version, 5);
        assert_eq!(state.sha256, remote_sha);
    }

    #[tokio::test]
    async fn pull_creates_backup_and_rejects_truncated() {
        // AC8: a valid pull creates the pre-pull backup; a corrupt download
        // leaves the local file byte-identical.
        let (sync, transport, dir) = test_sync().await;
        let remote_path = dir.join("remote.db");
        create_db(&remote_path, "remote").await;
        let remote_bytes = std::fs::read(&remote_path).unwrap();
        let remote_sha = sha256_hex(&remote_bytes);
        transport.set_remote(remote_bytes, 3).await;

        let local_before = sha256_file(&dir.join(LOCAL_DB_FILE)).unwrap();
        let pulled = sync.pull(false, None).await.unwrap();
        assert_eq!(pulled.sha256, remote_sha);
        assert!(Path::new(&pulled.backup_path).exists());
        assert_eq!(
            sha256_file(Path::new(&pulled.backup_path)).unwrap(),
            local_before
        );
        assert_eq!(sha256_file(&dir.join(LOCAL_DB_FILE)).unwrap(), remote_sha);

        let local_after = sha256_file(&dir.join(LOCAL_DB_FILE)).unwrap();
        let garbage = b"SQLite format 3\0not-a-real-database".to_vec();
        transport.set_remote(garbage, 4).await;
        let error = sync.pull(false, None).await.unwrap_err();
        assert!(matches!(error, CloudError::Integrity { .. }));
        assert_eq!(sha256_file(&dir.join(LOCAL_DB_FILE)).unwrap(), local_after);
    }

    #[tokio::test]
    async fn pull_refused_when_local_changed() {
        // AC9: local writes after the last push require an explicit push or
        // force pull.
        let (sync, transport, dir) = test_sync().await;
        sync.push(false).await.unwrap();
        let remote_sha = {
            let state = transport.state.lock().await;
            state.sha256.clone()
        };
        let db_path = dir.join(LOCAL_DB_FILE);
        append_row(&db_path, "changed-after-push").await;
        let local_sha = sha256_file(&db_path).unwrap();

        let error = sync.pull(false, None).await.unwrap_err();
        assert!(matches!(error, CloudError::LocalChanges));
        assert_eq!(sha256_file(&db_path).unwrap(), local_sha);
        assert_eq!(transport.state.lock().await.sha256, remote_sha);

        let pulled = sync.pull(true, None).await.unwrap();
        assert_eq!(pulled.sha256, remote_sha);
    }

    #[tokio::test]
    async fn startup_pull_failure_keeps_local() {
        // AC10: an unreachable server during startup leaves the local database
        // intact and reports the failure in the status.
        let dir = test_dir();
        let db_path = dir.join(LOCAL_DB_FILE);
        create_db(&db_path, "local").await;
        let before = std::fs::read(&db_path).unwrap();

        let mut config = CloudConfig::default_for(&dir);
        config.mode = CloudMode::Cloud;
        config.auto_sync = true;
        config.base_url = "https://127.0.0.1:1".to_string();
        cloud_config::save_config(&dir, &config).unwrap();

        let transport = Arc::new(MockTransport::new());
        transport.state.lock().await.fail_network = true;
        let sync = CloudSync::bootstrap_with(dir.clone(), Some(transport)).await;

        assert_eq!(std::fs::read(&db_path).unwrap(), before);
        let status = sync.status().await;
        assert!(status.last_error.is_some());
        assert_eq!(status.mode, CloudMode::Cloud);
    }
}
