use crate::application::connection_service::ConnectionService;
use crate::db::DbType;
use crate::models::{DbConnectionConfig, SshAuthType, SshConfig};
use crate::state::AppState;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use uuid::Uuid;
use zeroize::Zeroize;

pub const HANDOFF_PROTOCOL_VERSION: u8 = 1;
pub const MAX_FRAME_BYTES: usize = 1_048_576;
pub const MAX_UNIX_SOCKET_PATH_LEN: usize = 100;
pub const DETERMINISTIC_NAMESPACE: Uuid = Uuid::from_bytes([
    0x6f, 0x2d, 0x3a, 0x52, 0x6f, 0x6c, 0x4f, 0x5e, 0x9d, 0x0a, 0x2b, 0x8c, 0x7e, 0x4a, 0x1f, 0x30,
]);

const IO_TIMEOUT: Duration = Duration::from_secs(5);
const RESULT_TIMEOUT: Duration = Duration::from_secs(15);

static LAST_STATUS: LazyLock<RwLock<HandoffStatusView>> = LazyLock::new(|| {
    RwLock::new(HandoffStatusView {
        state: "idle".to_string(),
        last_code: None,
        last_message: None,
        last_connection_id: None,
        last_connection_name: None,
        updated_at: 0,
    })
});

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HandoffError {
    VersionUnsupported,
    UrlInvalid,
    HandoffBusy,
    TokenInvalid,
    TokenExpired,
    AlreadyDelivered,
    PayloadTooLarge,
    PeerRejected,
    Undeliverable(String),
    Cancelled,
    Locked,
    ImportFailed(String),
    ConnectFailed(String),
}

impl HandoffError {
    pub fn code(&self) -> &'static str {
        match self {
            Self::VersionUnsupported => "VERSION_UNSUPPORTED",
            Self::UrlInvalid => "URL_INVALID",
            Self::HandoffBusy => "HANDOFF_BUSY",
            Self::TokenInvalid => "TOKEN_INVALID",
            Self::TokenExpired => "TOKEN_EXPIRED",
            Self::AlreadyDelivered => "ALREADY_DELIVERED",
            Self::PayloadTooLarge => "PAYLOAD_TOO_LARGE",
            Self::PeerRejected => "PEER_REJECTED",
            Self::Undeliverable(_) => "UNDELIVERABLE",
            Self::Cancelled => "CANCELLED",
            Self::Locked => "LOCKED",
            Self::ImportFailed(_) => "IMPORT_FAILED",
            Self::ConnectFailed(_) => "CONNECT_FAILED",
        }
    }

    pub fn message(&self) -> String {
        match self {
            Self::VersionUnsupported => "Unsupported handoff protocol version".to_string(),
            Self::UrlInvalid => "Invalid handoff deep link URL".to_string(),
            Self::HandoffBusy => "Another handoff is currently active".to_string(),
            Self::TokenInvalid => "Invalid handoff token".to_string(),
            Self::TokenExpired => "Handoff token has expired".to_string(),
            Self::AlreadyDelivered => "Handoff token was already consumed".to_string(),
            Self::PayloadTooLarge => "Handoff payload exceeds 1 MiB limit".to_string(),
            Self::PeerRejected => "Peer process credentials rejected".to_string(),
            Self::Undeliverable(msg) => {
                if msg.is_empty() {
                    "2Shell handoff socket is unavailable".to_string()
                } else {
                    msg.clone()
                }
            }
            Self::Cancelled => "Handoff was cancelled".to_string(),
            Self::Locked => "Session locked".to_string(),
            Self::ImportFailed(msg) => {
                if msg.is_empty() {
                    "Failed to import connection".to_string()
                } else {
                    msg.clone()
                }
            }
            Self::ConnectFailed(msg) => {
                if msg.is_empty() {
                    "Connection saved but failed to connect".to_string()
                } else {
                    msg.clone()
                }
            }
        }
    }

    pub fn from_remote(code: &str, message: Option<String>) -> Self {
        let clean = message.unwrap_or_default();
        match code {
            "VERSION_UNSUPPORTED" => Self::VersionUnsupported,
            "URL_INVALID" => Self::UrlInvalid,
            "HANDOFF_BUSY" => Self::HandoffBusy,
            "TOKEN_INVALID" => Self::TokenInvalid,
            "TOKEN_EXPIRED" => Self::TokenExpired,
            "ALREADY_DELIVERED" => Self::AlreadyDelivered,
            "PAYLOAD_TOO_LARGE" => Self::PayloadTooLarge,
            "PEER_REJECTED" => Self::PeerRejected,
            "CANCELLED" => Self::Cancelled,
            "LOCKED" => Self::Locked,
            "IMPORT_FAILED" => Self::ImportFailed(clean),
            "CONNECT_FAILED" => Self::ConnectFailed(clean),
            _ => Self::Undeliverable(clean),
        }
    }
}

impl fmt::Display for HandoffError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.code(), self.message())
    }
}

impl std::error::Error for HandoffError {}

#[derive(Serialize, Deserialize, Clone)]
pub struct HandoffEnvelope {
    pub protocol: u8,
    pub connection: HandoffConnection,
    #[serde(default)]
    pub options: HandoffOptions,
    #[serde(default)]
    pub origin: Option<HandoffOrigin>,
}

impl fmt::Debug for HandoffEnvelope {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HandoffEnvelope")
            .field("protocol", &self.protocol)
            .field("connection", &self.connection)
            .field("options", &self.options)
            .field("origin", &self.origin)
            .finish()
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct HandoffConnection {
    pub id: Uuid,
    pub name: String,
    pub environment: String,
    #[serde(rename = "type")]
    pub db_type: String,
    pub host: String,
    pub port: u32,
    pub user: String,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub database: Option<String>,
    #[serde(rename = "defaultDatabase", default)]
    pub default_database: Option<String>,
    #[serde(rename = "authEnabled", default = "default_true")]
    pub auth_enabled: bool,
    #[serde(rename = "readOnly", default)]
    pub read_only: bool,
    pub ssh: HandoffSsh,
}

fn default_true() -> bool {
    true
}

impl fmt::Debug for HandoffConnection {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HandoffConnection")
            .field("id", &self.id)
            .field("name", &self.name)
            .field("environment", &self.environment)
            .field("db_type", &self.db_type)
            .field("host", &self.host)
            .field("port", &self.port)
            .field("user", &"***")
            .field("password", &"[REDACTED]")
            .field("database", &self.database)
            .field("default_database", &self.default_database)
            .field("auth_enabled", &self.auth_enabled)
            .field("read_only", &self.read_only)
            .field("ssh", &self.ssh)
            .finish()
    }
}

impl Drop for HandoffConnection {
    fn drop(&mut self) {
        if let Some(ref mut pw) = self.password {
            pw.zeroize();
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct HandoffSsh {
    pub host: String,
    pub port: u32,
    pub user: String,
    #[serde(rename = "authType")]
    pub auth_type: String,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(rename = "keyPath", default)]
    pub key_path: Option<String>,
    #[serde(rename = "privateKey", default)]
    pub private_key: Option<String>,
    #[serde(default)]
    pub passphrase: Option<String>,
}

impl fmt::Debug for HandoffSsh {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HandoffSsh")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("user", &"***")
            .field("auth_type", &self.auth_type)
            .field("key_path", &self.key_path)
            .field("password", &"[REDACTED]")
            .field("private_key", &"[REDACTED]")
            .field("passphrase", &"[REDACTED]")
            .finish()
    }
}

impl Drop for HandoffSsh {
    fn drop(&mut self) {
        if let Some(ref mut pw) = self.password {
            pw.zeroize();
        }
        if let Some(ref mut pk) = self.private_key {
            pk.zeroize();
        }
        if let Some(ref mut pp) = self.passphrase {
            pp.zeroize();
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct HandoffOptions {
    #[serde(rename = "autoConnect", default = "default_true")]
    pub auto_connect: bool,
    #[serde(rename = "readOnly", default)]
    pub read_only: bool,
}

impl Default for HandoffOptions {
    fn default() -> Self {
        Self {
            auto_connect: true,
            read_only: false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct HandoffOrigin {
    pub app: String,
    pub version: String,
    #[serde(rename = "profileId")]
    pub profile_id: String,
    #[serde(rename = "profileName")]
    pub profile_name: String,
    #[serde(rename = "sentAt")]
    pub sent_at: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HandoffReceivedEvent {
    pub connection_id: String,
    pub connection_name: String,
    pub auto_connect: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HandoffConnectedEvent {
    pub connection_id: String,
    pub connection_name: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HandoffErrorEvent {
    pub code: String,
    pub message: String,
    pub connection_id: Option<String>,
    pub connection_name: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HandoffStatusView {
    pub state: String,
    pub last_code: Option<String>,
    pub last_message: Option<String>,
    pub last_connection_id: Option<String>,
    pub last_connection_name: Option<String>,
    pub updated_at: u64,
}

#[derive(Clone)]
pub struct HandoffImportResult {
    pub connection_id: String,
    pub connection_name: String,
    pub auto_connect: bool,
    pub config: DbConnectionConfig,
}

impl fmt::Debug for HandoffImportResult {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("HandoffImportResult")
            .field("connection_id", &self.connection_id)
            .field("connection_name", &self.connection_name)
            .field("auto_connect", &self.auto_connect)
            .finish()
    }
}

pub trait HandoffEventSink: Send + Sync {
    fn emit_received(&self, event: HandoffReceivedEvent);
    fn emit_connected(&self, event: HandoffConnectedEvent);
    fn emit_error(&self, event: HandoffErrorEvent);
}

impl HandoffEventSink for AppHandle {
    fn emit_received(&self, event: HandoffReceivedEvent) {
        let _ = self.emit("handoff:received", event);
    }

    fn emit_connected(&self, event: HandoffConnectedEvent) {
        let _ = self.emit("handoff:connected", event);
    }

    fn emit_error(&self, event: HandoffErrorEvent) {
        let _ = self.emit("handoff:error", event);
    }
}

#[derive(Serialize)]
struct HelloRequest<'a> {
    v: u8,
    token: &'a str,
}

#[derive(Deserialize)]
struct ServerResponse {
    ok: bool,
    #[serde(default)]
    payload: Option<HandoffEnvelope>,
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    message: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ClientResult<'a> {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    connection_id: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    connecting: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    code: Option<&'a str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<&'a str>,
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn update_status(
    state: &str,
    code: Option<String>,
    message: Option<String>,
    connection_id: Option<String>,
    connection_name: Option<String>,
) {
    if let Ok(mut guard) = LAST_STATUS.write() {
        guard.state = state.to_string();
        guard.last_code = code;
        guard.last_message = message;
        guard.last_connection_id = connection_id;
        guard.last_connection_name = connection_name;
        guard.updated_at = now_unix_secs();
    }
}

pub fn get_handoff_status() -> HandoffStatusView {
    LAST_STATUS
        .read()
        .map(|g| g.clone())
        .unwrap_or(HandoffStatusView {
            state: "idle".to_string(),
            last_code: None,
            last_message: None,
            last_connection_id: None,
            last_connection_name: None,
            updated_at: 0,
        })
}

pub fn deterministic_id(profile_id: &str, db_host: &str, db_port: u16, db_user: &str) -> Uuid {
    let normalized_host = normalize_db_host(db_host);
    let name = format!(
        "{}|{}|{}|{}",
        profile_id.trim(),
        normalized_host,
        db_port,
        db_user.trim()
    );
    Uuid::new_v5(&DETERMINISTIC_NAMESPACE, name.as_bytes())
}

pub fn normalize_db_host(host: &str) -> String {
    let trimmed = host.trim();
    match trimmed.to_ascii_lowercase().as_str() {
        "localhost" | "127.0.0.1" | "::1" | "[::1]" => "127.0.0.1".to_string(),
        _ => trimmed.to_string(),
    }
}

pub fn normalize_environment(env: &str) -> String {
    match env.trim().to_ascii_lowercase().as_str() {
        "production" => "production".to_string(),
        "staging" => "staging".to_string(),
        "development" => "development".to_string(),
        "local" => "local".to_string(),
        _ => "local".to_string(),
    }
}

pub fn parse_deep_link(raw_url: &str) -> Result<(u8, String), HandoffError> {
    let parsed = url::Url::parse(raw_url).map_err(|_| HandoffError::UrlInvalid)?;

    if parsed.scheme() != "toketeo" {
        return Err(HandoffError::UrlInvalid);
    }

    if parsed.host_str() != Some("connect") {
        return Err(HandoffError::UrlInvalid);
    }

    if !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
        || parsed.fragment().is_some()
    {
        return Err(HandoffError::UrlInvalid);
    }

    if !parsed.path().is_empty() {
        return Err(HandoffError::UrlInvalid);
    }

    let mut version: Option<u8> = None;
    let mut token: Option<String> = None;

    for (key, value) in parsed.query_pairs() {
        match key.as_ref() {
            "v" => {
                if version.is_some() || value.is_empty() {
                    return Err(HandoffError::UrlInvalid);
                }
                if value.len() > 1 && value.starts_with('0') {
                    return Err(HandoffError::UrlInvalid);
                }
                let v_num: u8 = value.parse().map_err(|_| HandoffError::UrlInvalid)?;
                version = Some(v_num);
            }
            "token" => {
                if token.is_some() {
                    return Err(HandoffError::UrlInvalid);
                }
                token = Some(value.into_owned());
            }
            _ => return Err(HandoffError::UrlInvalid),
        }
    }

    let v = version.ok_or(HandoffError::UrlInvalid)?;
    if v != HANDOFF_PROTOCOL_VERSION {
        return Err(HandoffError::VersionUnsupported);
    }

    let tok = token.ok_or(HandoffError::UrlInvalid)?;
    if tok.len() != 43
        || !tok
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(HandoffError::UrlInvalid);
    }

    let decoded = URL_SAFE_NO_PAD
        .decode(tok.as_bytes())
        .map_err(|_| HandoffError::UrlInvalid)?;
    if decoded.len() != 32 {
        return Err(HandoffError::UrlInvalid);
    }

    Ok((v, tok))
}

#[cfg(unix)]
fn current_uid() -> u32 {
    unsafe { libc::geteuid() }
}

#[cfg(not(unix))]
fn current_uid() -> u32 {
    0
}

pub fn socket_path_with_env(
    xdg_runtime_dir: Option<&str>,
    tmpdir: Option<&str>,
    uid: u32,
) -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        let _ = (xdg_runtime_dir, tmpdir, uid);
        return PathBuf::from(r"\\.\pipe\2shell-handoff");
    }

    #[cfg(not(target_os = "windows"))]
    {
        #[cfg(target_os = "linux")]
        if let Some(xdg) = xdg_runtime_dir.map(str::trim).filter(|s| !s.is_empty()) {
            let candidate = PathBuf::from(xdg).join("2shell").join("handoff.sock");
            if candidate.to_string_lossy().len() <= MAX_UNIX_SOCKET_PATH_LEN {
                return candidate;
            }
        }

        #[cfg(not(target_os = "linux"))]
        let _ = xdg_runtime_dir;

        if let Some(tmp) = tmpdir.map(str::trim).filter(|s| !s.is_empty()) {
            let candidate = PathBuf::from(tmp).join(format!("2shell-handoff-{uid}.sock"));
            if candidate.to_string_lossy().len() <= MAX_UNIX_SOCKET_PATH_LEN {
                return candidate;
            }
        }

        PathBuf::from(format!("/tmp/2shell-handoff-{uid}.sock"))
    }
}

pub fn socket_path() -> PathBuf {
    let xdg = std::env::var("XDG_RUNTIME_DIR").ok();
    let tmpdir = std::env::var("TMPDIR").ok();
    socket_path_with_env(xdg.as_deref(), tmpdir.as_deref(), current_uid())
}

impl HandoffEnvelope {
    pub fn validate_and_normalize(&mut self) -> Result<DbConnectionConfig, HandoffError> {
        if self.protocol != HANDOFF_PROTOCOL_VERSION {
            return Err(HandoffError::VersionUnsupported);
        }

        let db_type = match self.connection.db_type.trim().to_ascii_lowercase().as_str() {
            "mariadb" => DbType::Mariadb,
            "mysql" => DbType::Mysql,
            _ => {
                return Err(HandoffError::ImportFailed(
                    "Unsupported database type for handoff v1".to_string(),
                ))
            }
        };

        if !(1..=65535).contains(&self.connection.port) {
            return Err(HandoffError::ImportFailed(
                "Database port out of range".to_string(),
            ));
        }
        if !(1..=65535).contains(&self.connection.ssh.port) {
            return Err(HandoffError::ImportFailed(
                "SSH port out of range".to_string(),
            ));
        }

        let trimmed_name: String = self.connection.name.trim().chars().take(120).collect();
        if trimmed_name.is_empty() {
            return Err(HandoffError::ImportFailed(
                "Connection name cannot be empty".to_string(),
            ));
        }
        self.connection.name = trimmed_name.clone();

        let normalized_host = normalize_db_host(&self.connection.host);
        if normalized_host.is_empty() || normalized_host.len() > 255 {
            return Err(HandoffError::ImportFailed(
                "Invalid database host".to_string(),
            ));
        }
        self.connection.host = normalized_host.clone();

        let db_user = self.connection.user.trim().to_string();
        if db_user.is_empty() || db_user.len() > 128 {
            return Err(HandoffError::ImportFailed(
                "Invalid database user".to_string(),
            ));
        }
        self.connection.user = db_user.clone();

        let ssh_host = self.connection.ssh.host.trim().to_string();
        if ssh_host.is_empty() || ssh_host.len() > 255 {
            return Err(HandoffError::ImportFailed("Invalid SSH host".to_string()));
        }
        self.connection.ssh.host = ssh_host.clone();

        let ssh_user = self.connection.ssh.user.trim().to_string();
        if ssh_user.is_empty() || ssh_user.len() > 128 {
            return Err(HandoffError::ImportFailed("Invalid SSH user".to_string()));
        }
        self.connection.ssh.user = ssh_user.clone();

        let ssh_auth_type = match self
            .connection
            .ssh
            .auth_type
            .trim()
            .to_ascii_lowercase()
            .as_str()
        {
            "key" => SshAuthType::Key,
            "password" => SshAuthType::Password,
            _ => {
                return Err(HandoffError::ImportFailed(
                    "Invalid SSH authType".to_string(),
                ))
            }
        };

        let normalized_env = normalize_environment(&self.connection.environment);
        self.connection.environment = normalized_env.clone();

        let clean_database = self
            .connection
            .database
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);
        let clean_default_db = self
            .connection
            .default_database
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);

        let key_path = self
            .connection
            .ssh
            .key_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);

        let private_key = if key_path.is_some() {
            None
        } else {
            self.connection
                .ssh
                .private_key
                .as_ref()
                .filter(|s| !s.is_empty())
                .cloned()
                .map(SecretString::from)
        };

        let ssh_password = self
            .connection
            .ssh
            .password
            .as_ref()
            .filter(|s| !s.is_empty())
            .cloned()
            .map(SecretString::from);

        let ssh_passphrase = self
            .connection
            .ssh
            .passphrase
            .as_ref()
            .filter(|s| !s.is_empty())
            .cloned()
            .map(SecretString::from);

        let db_password = self
            .connection
            .password
            .as_ref()
            .filter(|s| !s.is_empty())
            .cloned()
            .map(SecretString::from);

        let read_only = self.connection.read_only || self.options.read_only;

        Ok(DbConnectionConfig {
            id: Some(self.connection.id),
            name: trimmed_name,
            environment: normalized_env,
            db_type,
            host: normalized_host,
            port: self.connection.port as u16,
            user: db_user,
            password: db_password,
            database: clean_database,
            default_database: clean_default_db,
            auth_enabled: Some(self.connection.auth_enabled),
            auth_source: None,
            replica_set: None,
            direct_connection: None,
            ssl: None,
            ssh_tunnel: Some(SshConfig {
                host: ssh_host,
                port: self.connection.ssh.port as u16,
                user: ssh_user,
                auth_type: ssh_auth_type,
                password: ssh_password,
                private_key,
                passphrase: ssh_passphrase,
                key_path,
            }),
            read_only: Some(read_only),
            max_pool_size: None,
            idle_timeout: None,
            acquire_timeout: None,
            max_lifetime: None,
            keep_alive: None,
            metadata_cache_ttl: None,
            password_enc: None,
            password_nonce: None,
            ssh_enc: None,
            ssh_nonce: None,
        })
    }
}

async fn read_bounded_line<R: tokio::io::AsyncRead + Unpin>(
    reader: &mut BufReader<R>,
) -> Result<String, HandoffError> {
    let mut buf = Vec::new();
    let mut limited = reader.take((MAX_FRAME_BYTES + 1) as u64);
    let bytes_read = tokio::time::timeout(IO_TIMEOUT, limited.read_until(b'\n', &mut buf))
        .await
        .map_err(|_| HandoffError::Undeliverable("Timed out reading from handoff socket".into()))?
        .map_err(|_| HandoffError::Undeliverable("Failed reading from handoff socket".into()))?;

    if bytes_read == 0 {
        return Err(HandoffError::Undeliverable(
            "Handoff socket closed unexpectedly".into(),
        ));
    }

    if buf.len() > MAX_FRAME_BYTES {
        return Err(HandoffError::PayloadTooLarge);
    }

    let line = String::from_utf8(buf)
        .map_err(|_| HandoffError::ImportFailed("Invalid UTF-8 frame".into()))?;
    Ok(line)
}

#[cfg(unix)]
pub async fn receive_from_socket(
    path: &Path,
    token: &str,
) -> Result<HandoffEnvelope, HandoffError> {
    let stream = tokio::time::timeout(IO_TIMEOUT, tokio::net::UnixStream::connect(path))
        .await
        .map_err(|_| HandoffError::Undeliverable("Timed out connecting to 2Shell socket".into()))?
        .map_err(|_| HandoffError::Undeliverable("2Shell is no longer waiting".into()))?;

    let (read_half, mut write_half) = stream.into_split();
    let mut reader = BufReader::new(read_half);

    let hello = serde_json::to_string(&HelloRequest {
        v: HANDOFF_PROTOCOL_VERSION,
        token,
    })
    .map_err(|_| HandoffError::UrlInvalid)?;
    let hello_line = format!("{hello}\n");

    tokio::time::timeout(IO_TIMEOUT, write_half.write_all(hello_line.as_bytes()))
        .await
        .map_err(|_| HandoffError::Undeliverable("Timed out sending handoff token".into()))?
        .map_err(|_| HandoffError::Undeliverable("Failed sending handoff token".into()))?;

    let line = read_bounded_line(&mut reader).await?;
    let response: ServerResponse = serde_json::from_str(line.trim())
        .map_err(|_| HandoffError::ImportFailed("Invalid handoff envelope JSON".into()))?;

    if !response.ok {
        let code = response.code.as_deref().unwrap_or("UNDELIVERABLE");
        return Err(HandoffError::from_remote(code, response.message));
    }

    let mut envelope = response
        .payload
        .ok_or_else(|| HandoffError::ImportFailed("Missing handoff payload".into()))?;
    envelope.validate_and_normalize()?;
    Ok(envelope)
}

#[cfg(not(unix))]
pub async fn receive_from_socket(
    _path: &Path,
    _token: &str,
) -> Result<HandoffEnvelope, HandoffError> {
    Err(HandoffError::Undeliverable(
        "Local socket transport unavailable".into(),
    ))
}

pub async fn import_envelope(
    state: &AppState,
    mut envelope: HandoffEnvelope,
) -> Result<HandoffImportResult, HandoffError> {
    let config = envelope.validate_and_normalize()?;
    state
        .require_unlock()
        .await
        .map_err(|_| HandoffError::Locked)?;

    let connection_name = config.name.clone();
    let saved_id = ConnectionService::import_payload(state, config.clone())
        .await
        .map_err(|_| HandoffError::ImportFailed("Failed to persist connection".to_string()))?;

    Ok(HandoffImportResult {
        connection_id: saved_id,
        connection_name,
        auto_connect: envelope.options.auto_connect,
        config,
    })
}

pub async fn import_and_notify<S, F, Fut>(
    state: &AppState,
    envelope: HandoffEnvelope,
    sink: &S,
    connector: F,
) -> Result<HandoffImportResult, HandoffError>
where
    S: HandoffEventSink,
    F: FnOnce(DbConnectionConfig) -> Fut,
    Fut: std::future::Future<Output = Result<String, String>>,
{
    match import_envelope(state, envelope).await {
        Ok(result) => {
            update_status(
                "received",
                None,
                None,
                Some(result.connection_id.clone()),
                Some(result.connection_name.clone()),
            );
            sink.emit_received(HandoffReceivedEvent {
                connection_id: result.connection_id.clone(),
                connection_name: result.connection_name.clone(),
                auto_connect: result.auto_connect,
            });

            if result.auto_connect {
                match connector(result.config.clone()).await {
                    Ok(_) => {
                        update_status(
                            "connected",
                            None,
                            None,
                            Some(result.connection_id.clone()),
                            Some(result.connection_name.clone()),
                        );
                        sink.emit_connected(HandoffConnectedEvent {
                            connection_id: result.connection_id.clone(),
                            connection_name: result.connection_name.clone(),
                        });
                    }
                    Err(err_msg) => {
                        let connect_err = HandoffError::ConnectFailed(err_msg);
                        update_status(
                            "error",
                            Some(connect_err.code().to_string()),
                            Some(connect_err.message()),
                            Some(result.connection_id.clone()),
                            Some(result.connection_name.clone()),
                        );
                        sink.emit_error(HandoffErrorEvent {
                            code: connect_err.code().to_string(),
                            message: connect_err.message(),
                            connection_id: Some(result.connection_id.clone()),
                            connection_name: Some(result.connection_name.clone()),
                        });
                        return Err(connect_err);
                    }
                }
            }

            Ok(result)
        }
        Err(err) => {
            update_status(
                "error",
                Some(err.code().to_string()),
                Some(err.message()),
                None,
                None,
            );
            sink.emit_error(HandoffErrorEvent {
                code: err.code().to_string(),
                message: err.message(),
                connection_id: None,
                connection_name: None,
            });
            Err(err)
        }
    }
}

#[cfg(unix)]
pub async fn execute_socket_handoff(
    state: &AppState,
    path: &Path,
    token: &str,
) -> Result<HandoffImportResult, HandoffError> {
    let stream = tokio::time::timeout(IO_TIMEOUT, tokio::net::UnixStream::connect(path))
        .await
        .map_err(|_| HandoffError::Undeliverable("Timed out connecting to 2Shell socket".into()))?
        .map_err(|_| HandoffError::Undeliverable("2Shell is no longer waiting".into()))?;

    let (read_half, mut write_half) = stream.into_split();
    let mut reader = BufReader::new(read_half);

    let hello = serde_json::to_string(&HelloRequest {
        v: HANDOFF_PROTOCOL_VERSION,
        token,
    })
    .map_err(|_| HandoffError::UrlInvalid)?;
    let hello_line = format!("{hello}\n");

    tokio::time::timeout(IO_TIMEOUT, write_half.write_all(hello_line.as_bytes()))
        .await
        .map_err(|_| HandoffError::Undeliverable("Timed out sending handoff token".into()))?
        .map_err(|_| HandoffError::Undeliverable("Failed sending handoff token".into()))?;

    let line = read_bounded_line(&mut reader).await?;
    let response: ServerResponse = serde_json::from_str(line.trim())
        .map_err(|_| HandoffError::ImportFailed("Invalid handoff envelope JSON".into()))?;

    if !response.ok {
        let code = response.code.as_deref().unwrap_or("UNDELIVERABLE");
        return Err(HandoffError::from_remote(code, response.message));
    }

    let envelope = response
        .payload
        .ok_or_else(|| HandoffError::ImportFailed("Missing handoff payload".into()))?;

    match import_envelope(state, envelope).await {
        Ok(result) => {
            let ack = serde_json::to_string(&ClientResult {
                ok: true,
                connection_id: Some(&result.connection_id),
                connecting: Some(result.auto_connect),
                code: None,
                message: None,
            })
            .unwrap_or_default();
            let ack_line = format!("{ack}\n");
            let _ = tokio::time::timeout(RESULT_TIMEOUT, write_half.write_all(ack_line.as_bytes()))
                .await;
            Ok(result)
        }
        Err(err) => {
            let err_msg = err.message();
            let nack = serde_json::to_string(&ClientResult {
                ok: false,
                connection_id: None,
                connecting: None,
                code: Some(err.code()),
                message: Some(&err_msg),
            })
            .unwrap_or_default();
            let nack_line = format!("{nack}\n");
            let _ =
                tokio::time::timeout(RESULT_TIMEOUT, write_half.write_all(nack_line.as_bytes()))
                    .await;
            Err(err)
        }
    }
}

#[cfg(not(unix))]
pub async fn execute_socket_handoff(
    state: &AppState,
    path: &Path,
    token: &str,
) -> Result<HandoffImportResult, HandoffError> {
    let envelope = receive_from_socket(path, token).await?;
    import_envelope(state, envelope).await
}

pub fn handle_url(app: AppHandle, raw_url: String) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }

    tauri::async_runtime::spawn(async move {
        let (_, token) = match parse_deep_link(&raw_url) {
            Ok(parsed) => parsed,
            Err(err) => {
                update_status(
                    "error",
                    Some(err.code().to_string()),
                    Some(err.message()),
                    None,
                    None,
                );
                app.emit_error(HandoffErrorEvent {
                    code: err.code().to_string(),
                    message: err.message(),
                    connection_id: None,
                    connection_name: None,
                });
                return;
            }
        };

        let path = socket_path();
        let state = app.state::<AppState>();

        match execute_socket_handoff(&state, &path, &token).await {
            Ok(result) => {
                update_status(
                    "received",
                    None,
                    None,
                    Some(result.connection_id.clone()),
                    Some(result.connection_name.clone()),
                );
                app.emit_received(HandoffReceivedEvent {
                    connection_id: result.connection_id.clone(),
                    connection_name: result.connection_name.clone(),
                    auto_connect: result.auto_connect,
                });

                if result.auto_connect {
                    match ConnectionService::connect(&state, result.config).await {
                        Ok(_) => {
                            update_status(
                                "connected",
                                None,
                                None,
                                Some(result.connection_id.clone()),
                                Some(result.connection_name.clone()),
                            );
                            app.emit_connected(HandoffConnectedEvent {
                                connection_id: result.connection_id,
                                connection_name: result.connection_name,
                            });
                        }
                        Err(_) => {
                            let err = HandoffError::ConnectFailed(
                                "Connection imported but failed to establish session".to_string(),
                            );
                            update_status(
                                "error",
                                Some(err.code().to_string()),
                                Some(err.message()),
                                Some(result.connection_id.clone()),
                                Some(result.connection_name.clone()),
                            );
                            app.emit_error(HandoffErrorEvent {
                                code: err.code().to_string(),
                                message: err.message(),
                                connection_id: Some(result.connection_id),
                                connection_name: Some(result.connection_name),
                            });
                        }
                    }
                }
            }
            Err(err) => {
                update_status(
                    "error",
                    Some(err.code().to_string()),
                    Some(err.message()),
                    None,
                    None,
                );
                app.emit_error(HandoffErrorEvent {
                    code: err.code().to_string(),
                    message: err.message(),
                    connection_id: None,
                    connection_name: None,
                });
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::Storage;
    use std::sync::Mutex;

    const VALID_TOKEN: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

    struct RecordingSink {
        received: Mutex<Vec<HandoffReceivedEvent>>,
        connected: Mutex<Vec<HandoffConnectedEvent>>,
        errors: Mutex<Vec<HandoffErrorEvent>>,
    }

    impl RecordingSink {
        fn new() -> Self {
            Self {
                received: Mutex::new(Vec::new()),
                connected: Mutex::new(Vec::new()),
                errors: Mutex::new(Vec::new()),
            }
        }
    }

    impl HandoffEventSink for RecordingSink {
        fn emit_received(&self, event: HandoffReceivedEvent) {
            self.received.lock().unwrap().push(event);
        }

        fn emit_connected(&self, event: HandoffConnectedEvent) {
            self.connected.lock().unwrap().push(event);
        }

        fn emit_error(&self, event: HandoffErrorEvent) {
            self.errors.lock().unwrap().push(event);
        }
    }

    fn sample_envelope_json() -> &'static str {
        r#"{
          "protocol": 1,
          "connection": {
            "id": "8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11",
            "name": "felizviajeapi · root@127.0.0.1:3306",
            "environment": "production",
            "type": "mariadb",
            "host": "localhost",
            "port": 3306,
            "user": "root",
            "password": "super-secret-db-password",
            "database": null,
            "defaultDatabase": null,
            "authEnabled": true,
            "readOnly": false,
            "ssh": {
              "host": "165.232.158.163",
              "port": 36280,
              "user": "root",
              "authType": "key",
              "keyPath": null,
              "privateKey": "-----BEGIN OPENSSH PRIVATE KEY-----\ntest",
              "passphrase": null
            }
          },
          "options": {
            "autoConnect": true,
            "readOnly": false
          },
          "origin": {
            "app": "2shell",
            "version": "0.1.0",
            "profileId": "p1",
            "profileName": "felizviajeapi",
            "sentAt": 1760000000
          }
        }"#
    }

    async fn make_test_state(unlocked: bool) -> (AppState, PathBuf) {
        let path = std::env::temp_dir().join(format!("toketeo-handoff-{}.db", Uuid::new_v4()));
        std::fs::File::create(&path).expect("create temp db");
        let storage = Storage::new(path.clone()).await.expect("init storage");
        let state = AppState::new(storage).await;
        if unlocked {
            state.set_master_key([7u8; 32], 3600).await;
        }
        (state, path)
    }

    #[test]
    fn parse_deep_link_accepts_valid_url() {
        let url = format!("toketeo://connect?v=1&token={VALID_TOKEN}");
        let (v, token) = parse_deep_link(&url).expect("should parse valid deep link");
        assert_eq!(v, 1);
        assert_eq!(token, VALID_TOKEN);
    }

    #[test]
    fn parse_deep_link_rejects_invalid_urls() {
        let bad_scheme = format!("http://connect?v=1&token={VALID_TOKEN}");
        assert_eq!(parse_deep_link(&bad_scheme), Err(HandoffError::UrlInvalid));

        let bad_host = format!("toketeo://other?v=1&token={VALID_TOKEN}");
        assert_eq!(parse_deep_link(&bad_host), Err(HandoffError::UrlInvalid));

        let unsupported_v = format!("toketeo://connect?v=2&token={VALID_TOKEN}");
        assert_eq!(
            parse_deep_link(&unsupported_v),
            Err(HandoffError::VersionUnsupported)
        );

        assert_eq!(
            parse_deep_link("toketeo://connect?v=1"),
            Err(HandoffError::UrlInvalid)
        );
        assert_eq!(
            parse_deep_link("toketeo://connect?v=1&token=short"),
            Err(HandoffError::UrlInvalid)
        );

        let extra_param = format!("toketeo://connect?v=1&token={VALID_TOKEN}&extra=1");
        assert_eq!(parse_deep_link(&extra_param), Err(HandoffError::UrlInvalid));

        let with_fragment = format!("toketeo://connect?v=1&token={VALID_TOKEN}#frag");
        assert_eq!(
            parse_deep_link(&with_fragment),
            Err(HandoffError::UrlInvalid)
        );

        let with_path = format!("toketeo://connect/sub?v=1&token={VALID_TOKEN}");
        assert_eq!(parse_deep_link(&with_path), Err(HandoffError::UrlInvalid));
    }

    #[test]
    fn envelope_deserializes_and_normalizes_hosts_and_keys() {
        let mut env: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize sample envelope");
        let cfg = env
            .validate_and_normalize()
            .expect("validate sample envelope");
        assert_eq!(cfg.host, "127.0.0.1");
        assert_eq!(cfg.db_type, DbType::Mariadb);
        assert_eq!(cfg.port, 3306);

        assert_eq!(normalize_db_host("localhost"), "127.0.0.1");
        assert_eq!(normalize_db_host("127.0.0.1"), "127.0.0.1");
        assert_eq!(normalize_db_host("::1"), "127.0.0.1");
        assert_eq!(normalize_db_host("[::1]"), "127.0.0.1");
        assert_eq!(normalize_db_host("10.0.0.5"), "10.0.0.5");

        let debug_str = format!("{:?}", env);
        assert!(!debug_str.contains("super-secret-db-password"));
        assert!(!debug_str.contains("BEGIN OPENSSH PRIVATE KEY"));
    }

    #[test]
    fn envelope_rejects_unknown_type_invalid_port_and_unknown_connection_fields() {
        let mut bad_type: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");
        bad_type.connection.db_type = "postgres".to_string();
        assert!(matches!(
            bad_type.validate_and_normalize(),
            Err(HandoffError::ImportFailed(_))
        ));

        let mut bad_port: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");
        bad_port.connection.port = 70000;
        assert!(matches!(
            bad_port.validate_and_normalize(),
            Err(HandoffError::ImportFailed(_))
        ));

        let mut zero_port: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");
        zero_port.connection.ssh.port = 0;
        assert!(matches!(
            zero_port.validate_and_normalize(),
            Err(HandoffError::ImportFailed(_))
        ));

        let unknown_field_json = r#"{
          "protocol": 1,
          "connection": {
            "id": "6f2d3a52-6f6c-4f5e-9d0a-2b8c7e4a1f30",
            "name": "demo",
            "environment": "local",
            "type": "mariadb",
            "host": "127.0.0.1",
            "port": 3306,
            "user": "root",
            "password": null,
            "authEnabled": true,
            "unexpectedField": true,
            "ssh": {
              "host": "203.0.113.10",
              "port": 22,
              "user": "root",
              "authType": "key",
              "keyPath": "/home/demo/.ssh/id_ed25519",
              "privateKey": null,
              "passphrase": null
            }
          }
        }"#;
        assert!(serde_json::from_str::<HandoffEnvelope>(unknown_field_json).is_err());
    }

    #[test]
    fn socket_path_falls_back_when_xdg_runtime_dir_missing_or_too_long() {
        let short = socket_path_with_env(Some("/run/user/1000"), None, 1000);
        assert_eq!(short, PathBuf::from("/run/user/1000/2shell/handoff.sock"));

        let missing = socket_path_with_env(None, None, 1000);
        assert_eq!(missing, PathBuf::from("/tmp/2shell-handoff-1000.sock"));

        let long_dir = format!("/run/user/{}", "a".repeat(95));
        let fallback = socket_path_with_env(Some(&long_dir), None, 1000);
        assert_eq!(fallback, PathBuf::from("/tmp/2shell-handoff-1000.sock"));
    }

    #[tokio::test]
    async fn import_envelope_when_locked_returns_locked_and_writes_nothing() {
        let (state, db_path) = make_test_state(false).await;
        let env: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");

        let res = import_envelope(&state, env).await;
        assert_eq!(res.unwrap_err(), HandoffError::Locked);

        let all = state
            .storage
            .get_all_connections()
            .await
            .expect("list connections");
        assert!(all.is_empty());
        let _ = std::fs::remove_file(db_path);
    }

    #[tokio::test]
    async fn import_envelope_when_unlocked_encrypts_secrets_and_upserts_by_id() {
        let (state, db_path) = make_test_state(true).await;
        let env: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");

        let first = import_envelope(&state, env.clone())
            .await
            .expect("first import");
        assert_eq!(first.connection_id, "8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11");

        let stored = state
            .storage
            .get_connection(&first.connection_id)
            .await
            .expect("load stored connection");
        assert!(stored.password.is_none());
        assert!(stored.password_enc.is_some());
        assert!(stored.ssh_enc.is_some());

        let mut updated_env = env;
        updated_env.connection.name = "updated-name".to_string();
        let second = import_envelope(&state, updated_env)
            .await
            .expect("second import");
        assert_eq!(second.connection_id, first.connection_id);

        let all = state
            .storage
            .get_all_connections()
            .await
            .expect("list connections");
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].name, "updated-name");
        let _ = std::fs::remove_file(db_path);
    }

    #[tokio::test]
    async fn import_and_notify_respects_auto_connect_flag() {
        let (state, db_path) = make_test_state(true).await;
        let sink = RecordingSink::new();

        let mut env_no_connect: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");
        env_no_connect.options.auto_connect = false;

        let mut connect_called = false;
        import_and_notify(&state, env_no_connect, &sink, |_cfg| {
            connect_called = true;
            async { Ok("ok".to_string()) }
        })
        .await
        .expect("import without autoConnect");

        assert!(!connect_called);
        assert_eq!(sink.received.lock().unwrap().len(), 1);
        assert!(sink.connected.lock().unwrap().is_empty());

        let env_connect: HandoffEnvelope =
            serde_json::from_str(sample_envelope_json()).expect("deserialize");
        let mut connect_called_true = false;
        import_and_notify(&state, env_connect, &sink, |cfg| {
            connect_called_true = true;
            async move { Ok(cfg.id.unwrap().to_string()) }
        })
        .await
        .expect("import with autoConnect");

        assert!(connect_called_true);
        assert_eq!(sink.received.lock().unwrap().len(), 2);
        assert_eq!(sink.connected.lock().unwrap().len(), 1);
        let _ = std::fs::remove_file(db_path);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn execute_socket_handoff_completes_three_step_handshake() {
        let (state, db_path) = make_test_state(true).await;
        let sock_path = std::env::temp_dir().join(format!("toketeo-test-{}.sock", Uuid::new_v4()));
        let listener = tokio::net::UnixListener::bind(&sock_path).expect("bind temp unix socket");

        let server_task = tokio::spawn(async move {
            let (stream, _) = listener.accept().await.expect("accept client");
            let (r, mut w) = stream.into_split();
            let mut reader = BufReader::new(r);
            let mut hello_line = String::new();
            reader
                .read_line(&mut hello_line)
                .await
                .expect("read hello line");
            let hello: serde_json::Value =
                serde_json::from_str(hello_line.trim()).expect("parse hello");
            assert_eq!(hello["v"], 1);
            assert_eq!(hello["token"], VALID_TOKEN);

            let payload_val: serde_json::Value =
                serde_json::from_str(sample_envelope_json()).expect("sample json");
            let reply = serde_json::json!({
                "ok": true,
                "payload": payload_val
            });
            let reply_line = format!("{reply}\n");
            w.write_all(reply_line.as_bytes())
                .await
                .expect("write payload");

            let mut ack_line = String::new();
            reader.read_line(&mut ack_line).await.expect("read ack");
            let ack: serde_json::Value = serde_json::from_str(ack_line.trim()).expect("parse ack");
            assert_eq!(ack["ok"], true);
            assert_eq!(ack["connectionId"], "8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11");
            assert_eq!(ack["connecting"], true);
        });

        let result = execute_socket_handoff(&state, &sock_path, VALID_TOKEN)
            .await
            .expect("execute socket handoff");
        assert_eq!(result.connection_id, "8f14e45f-ceea-467f-a8d0-1f0a4f0f9c11");

        server_task.await.expect("server task finished");
        let _ = std::fs::remove_file(sock_path);
        let _ = std::fs::remove_file(db_path);
    }
}
