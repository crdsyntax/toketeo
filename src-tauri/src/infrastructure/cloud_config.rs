use crate::infrastructure::crypto::{decrypt, encrypt, KEY_LEN};
use crate::models::cloud::{CloudConfig, CloudError, EncryptedToken, DEFAULT_CA_PEM_FILE};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use rand::RngCore;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

pub const CLOUD_CONFIG_FILE: &str = "cloud.json";
pub const CLOUD_KEY_FILE: &str = "cloud.key";
pub const CLOUD_TOKEN_FILE: &str = "cloud.token";
pub const CLOUD_BACKUP_SUFFIX: &str = ".bak";

const EMBEDDED_CA_PEM: &str = include_str!("dbhub-ca.pem");

pub fn config_path(app_dir: &Path) -> PathBuf {
    app_dir.join(CLOUD_CONFIG_FILE)
}

fn key_path(app_dir: &Path) -> PathBuf {
    app_dir.join(CLOUD_KEY_FILE)
}

fn token_path(app_dir: &Path) -> PathBuf {
    app_dir.join(CLOUD_TOKEN_FILE)
}

/// Writes the embedded public CA when missing. The file is public material and
/// is not a secret, so it is created with 0644.
pub fn ensure_defaults(app_dir: &Path) -> Result<(), CloudError> {
    let ca_path = app_dir.join(DEFAULT_CA_PEM_FILE);
    if !ca_path.exists() {
        fs::write(&ca_path, EMBEDDED_CA_PEM).map_err(|e| CloudError::Config {
            detail: format!("cannot write CA file: {e}"),
        })?;
    }
    Ok(())
}

pub fn load_or_default(app_dir: &Path) -> CloudConfig {
    let path = config_path(app_dir);
    let mut config = match fs::read(&path) {
        Ok(bytes) => match serde_json::from_slice::<CloudConfig>(&bytes) {
            Ok(config) => config,
            Err(error) => {
                tracing::warn!("cloud.json is malformed ({error}); falling back to local mode");
                CloudConfig::default_for(app_dir)
            }
        },
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            CloudConfig::default_for(app_dir)
        }
        Err(error) => {
            tracing::warn!("cannot read cloud.json ({error}); falling back to local mode");
            CloudConfig::default_for(app_dir)
        }
    };

    if config.ca_pem_path.trim().is_empty() {
        config.ca_pem_path = app_dir
            .join(DEFAULT_CA_PEM_FILE)
            .to_string_lossy()
            .to_string();
    }
    config
}

pub fn save_config(app_dir: &Path, config: &CloudConfig) -> Result<(), CloudError> {
    fs::create_dir_all(app_dir).map_err(|e| CloudError::Config {
        detail: format!("cannot create app data directory: {e}"),
    })?;

    let json = serde_json::to_vec_pretty(config).map_err(|e| CloudError::Config {
        detail: format!("cannot serialize cloud.json: {e}"),
    })?;

    let target = config_path(app_dir);
    let tmp = app_dir.join(format!(".{CLOUD_CONFIG_FILE}.tmp"));
    write_private(&tmp, &json)?;

    if target.exists() {
        let backup = app_dir.join(format!("{CLOUD_CONFIG_FILE}{CLOUD_BACKUP_SUFFIX}"));
        fs::copy(&target, &backup).map_err(|e| CloudError::Config {
            detail: format!("cannot create cloud.json backup: {e}"),
        })?;
        set_private_permissions(&backup)?;
    }

    fs::rename(&tmp, &target).map_err(|e| CloudError::Config {
        detail: format!("cannot replace cloud.json: {e}"),
    })?;
    set_private_permissions(&target)?;
    Ok(())
}

fn write_private(path: &Path, bytes: &[u8]) -> Result<(), CloudError> {
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(path).map_err(|e| CloudError::Config {
        detail: format!("cannot open {}: {e}", path.display()),
    })?;
    file.write_all(bytes).map_err(|e| CloudError::Config {
        detail: format!("cannot write {}: {e}", path.display()),
    })?;
    file.sync_all().map_err(|e| CloudError::Config {
        detail: format!("cannot flush {}: {e}", path.display()),
    })?;
    set_private_permissions(path)
}

fn set_private_permissions(path: &Path) -> Result<(), CloudError> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600)).map_err(|e| {
            CloudError::Config {
                detail: format!("cannot set private permissions on {}: {e}", path.display()),
            }
        })?;
    }
    #[cfg(not(unix))]
    {
        let _ = path;
    }
    Ok(())
}

/// Returns the AES-256-GCM key used for the cloud token, creating it with 0600
/// permissions on first use.
pub fn load_or_create_key(app_dir: &Path) -> Result<[u8; KEY_LEN], CloudError> {
    let path = key_path(app_dir);
    if path.exists() {
        let mut file = File::open(&path).map_err(|e| CloudError::Config {
            detail: format!("cannot read cloud.key: {e}"),
        })?;
        let mut key = [0u8; KEY_LEN];
        file.read_exact(&mut key).map_err(|e| CloudError::Config {
            detail: format!("cloud.key has an invalid length: {e}"),
        })?;
        return Ok(key);
    }

    let mut key = [0u8; KEY_LEN];
    rand::rngs::OsRng.fill_bytes(&mut key);
    write_private(&path, &key)?;
    Ok(key)
}

pub fn encrypt_token(app_dir: &Path, token: &str) -> Result<EncryptedToken, CloudError> {
    let key = load_or_create_key(app_dir)?;
    let (ciphertext, nonce) = encrypt(token, &key).map_err(|e| CloudError::Config {
        detail: format!("cannot encrypt cloud token: {e}"),
    })?;
    Ok(EncryptedToken {
        nonce: STANDARD.encode(nonce),
        ciphertext: STANDARD.encode(ciphertext),
    })
}

pub fn decrypt_token(app_dir: &Path, token: &EncryptedToken) -> Result<String, CloudError> {
    let key = load_or_create_key(app_dir)?;
    let nonce: [u8; crate::infrastructure::crypto::NONCE_LEN] = STANDARD
        .decode(&token.nonce)
        .ok()
        .and_then(|bytes| bytes.try_into().ok())
        .ok_or_else(|| CloudError::Config {
            detail: "cloud token nonce is invalid".to_string(),
        })?;
    let ciphertext = STANDARD
        .decode(&token.ciphertext)
        .map_err(|_| CloudError::Config {
            detail: "cloud token ciphertext is invalid".to_string(),
        })?;
    decrypt(&ciphertext, &nonce, &key).map_err(|e| CloudError::Config {
        detail: format!("cannot decrypt cloud token: {e}"),
    })
}

/// One-shot provisioning: `<app_data_dir>/cloud.token` is encrypted into
/// `cloud.json` and removed. Returns true when a token file was consumed.
pub fn import_provisioned_token(app_dir: &Path) -> Result<bool, CloudError> {
    let path = token_path(app_dir);
    if !path.exists() {
        return Ok(false);
    }
    set_private_permissions(&path)?;

    let token = fs::read_to_string(&path).map_err(|e| CloudError::Config {
        detail: format!("cannot read cloud.token: {e}"),
    })?;
    let token = token.trim();
    if token.is_empty() {
        let _ = fs::remove_file(&path);
        return Ok(false);
    }

    let mut config = load_or_default(app_dir);
    config.token_enc = Some(encrypt_token(app_dir, token)?);
    save_config(app_dir, &config)?;
    fs::remove_file(&path).map_err(|e| CloudError::Config {
        detail: format!("cannot remove cloud.token after import: {e}"),
    })?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::cloud::CloudMode;
    use uuid::Uuid;

    fn test_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("toketeo_cloud_cfg_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn defaults_to_local() {
        // AC1: default mode is local and does not require any network settings.
        let dir = test_dir();
        let config = load_or_default(&dir);
        assert_eq!(config.mode, CloudMode::Local);
        assert!(!config.auto_sync);
        assert!(!config.has_token());
        assert!(config.ca_pem_path.ends_with(DEFAULT_CA_PEM_FILE));
    }

    #[test]
    fn malformed_falls_back_to_local() {
        // AC3: a malformed cloud.json cannot abort startup.
        let dir = test_dir();
        fs::write(config_path(&dir), b"{not-json").unwrap();
        let config = load_or_default(&dir);
        assert_eq!(config.mode, CloudMode::Local);
    }

    #[test]
    fn config_view_hides_token() {
        // AC4: the IPC view never contains the bearer token.
        let dir = test_dir();
        let mut config = CloudConfig::default_for(&dir);
        let token = "toketeo-super-secret-token";
        config.token_enc = Some(encrypt_token(&dir, token).unwrap());
        save_config(&dir, &config).unwrap();

        let view = config.view();
        let json = serde_json::to_string(&view).unwrap();
        assert!(view.has_token);
        assert!(!json.contains(token));
        assert!(!format!("{config:?}").contains(token));

        let disk = fs::read_to_string(config_path(&dir)).unwrap();
        assert!(!disk.contains(token));
        assert!(disk.contains("token_enc"));

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(config_path(&dir))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
            let key_mode = fs::metadata(key_path(&dir)).unwrap().permissions().mode();
            assert_eq!(key_mode & 0o777, 0o600);
        }
    }

    #[test]
    fn provisioned_token_imported_once() {
        // AC12: cloud.token is encrypted, persisted and removed once.
        let dir = test_dir();
        fs::write(token_path(&dir), "provisioned-token\n").unwrap();

        assert!(import_provisioned_token(&dir).unwrap());
        let config = load_or_default(&dir);
        let encrypted = config.token_enc.as_ref().expect("token must be stored");
        assert_eq!(decrypt_token(&dir, encrypted).unwrap(), "provisioned-token");
        assert!(!token_path(&dir).exists());
        assert!(!fs::read_to_string(config_path(&dir))
            .unwrap()
            .contains("provisioned-token"));

        assert!(!import_provisioned_token(&dir).unwrap());
    }
}
