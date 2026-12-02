use crate::db::PoolConfig;
use crate::error::AppResult;
use crate::infrastructure::crypto;
use crate::models::DbConnectionConfig;
use crate::state::AppState;
use secrecy::ExposeSecret;
use serde_json;
use std::time::Duration;
use uuid::Uuid;

use crate::infrastructure::database::connection_string_builder::ConnectionStringBuilder;
use crate::infrastructure::drivers::driver_factory::DriverFactory;

pub struct ConnectionService;

pub const REDACTED: &str = "********";

impl ConnectionService {
    fn encrypt_connection(config: &mut DbConnectionConfig, key: &[u8; 32]) -> AppResult<()> {
        if let Some(ref pw) = config.password {
            let plaintext = pw.expose_secret();
            if !plaintext.is_empty() {
                let (enc, nonce) =
                    crypto::encrypt(plaintext, key).map_err(crate::error::AppError::Auth)?;
                config.password_enc = Some(enc);
                config.password_nonce = Some(nonce.to_vec());
                config.password = None;
            }
        }
        if let Some(ref ssh) = config.ssh_tunnel {
            let mut ssh_fields = Vec::new();
            if let Some(ref pw) = ssh.password {
                if !pw.expose_secret().is_empty() {
                    ssh_fields.push(("password", pw.expose_secret().to_string()));
                }
            }
            if let Some(ref pk) = ssh.private_key {
                if !pk.expose_secret().is_empty() {
                    ssh_fields.push(("private_key", pk.expose_secret().to_string()));
                }
            }
            if let Some(ref pp) = ssh.passphrase {
                if !pp.expose_secret().is_empty() {
                    ssh_fields.push(("passphrase", pp.expose_secret().to_string()));
                }
            }
            if !ssh_fields.is_empty() {
                let ssh_json = serde_json::to_string(&ssh_fields).unwrap_or_default();
                let (enc, nonce) =
                    crypto::encrypt(&ssh_json, key).map_err(crate::error::AppError::Auth)?;
                config.ssh_enc = Some(enc);
                config.ssh_nonce = Some(nonce.to_vec());

                if let Some(ref mut ssh) = config.ssh_tunnel {
                    ssh.password = None;
                    ssh.private_key = None;
                    ssh.passphrase = None;
                }
            }
        }
        Ok(())
    }

    fn encrypt_database_credential(
        cred: &mut crate::models::DatabaseCredential,
        key: &[u8; 32],
    ) -> AppResult<()> {
        if let Some(ref pw) = cred.password {
            let plaintext = pw.expose_secret();
            if !plaintext.is_empty() {
                let (enc, nonce) =
                    crypto::encrypt(plaintext, key).map_err(crate::error::AppError::Auth)?;
                cred.password_enc = Some(enc);
                cred.password_nonce = Some(nonce.to_vec());
                cred.password = None;
            }
        }
        Ok(())
    }

    pub(crate) fn decrypt_database_credential(
        cred: &mut crate::models::DatabaseCredential,
        key: &[u8; 32],
    ) -> AppResult<()> {
        if let Some(ref enc) = cred.password_enc.clone() {
            if let Some(ref nonce_vec) = cred.password_nonce.clone() {
                if nonce_vec.len() == 12 {
                    let mut nonce = [0u8; 12];
                    nonce.copy_from_slice(nonce_vec);
                    if let Ok(plaintext) = crypto::decrypt(enc, &nonce, key) {
                        cred.password = Some(secrecy::SecretString::from(plaintext));
                    }
                }
            }
        }
        Ok(())
    }

    pub(crate) fn decrypt_connection(
        config: &mut DbConnectionConfig,
        key: &[u8; 32],
    ) -> AppResult<()> {
        if let Some(ref enc) = config.password_enc.clone() {
            if let Some(ref nonce_vec) = config.password_nonce.clone() {
                if nonce_vec.len() == 12 {
                    let mut nonce = [0u8; 12];
                    nonce.copy_from_slice(nonce_vec);
                    if let Ok(plaintext) = crypto::decrypt(enc, &nonce, key) {
                        config.password = Some(secrecy::SecretString::from(plaintext));
                    }
                }
            }
        }
        if let Some(ref enc) = config.ssh_enc.clone() {
            if let Some(ref nonce_vec) = config.ssh_nonce.clone() {
                if nonce_vec.len() == 12 {
                    let mut nonce = [0u8; 12];
                    nonce.copy_from_slice(nonce_vec);
                    if let Ok(plaintext) = crypto::decrypt(enc, &nonce, key) {
                        if let Ok(ssh_fields) =
                            serde_json::from_str::<Vec<(String, String)>>(&plaintext)
                        {
                            if let Some(ref mut ssh) = config.ssh_tunnel {
                                for (field, value) in ssh_fields {
                                    match field.as_str() {
                                        "password" => {
                                            ssh.password = Some(secrecy::SecretString::from(value))
                                        }
                                        "private_key" => {
                                            ssh.private_key =
                                                Some(secrecy::SecretString::from(value))
                                        }
                                        "passphrase" => {
                                            ssh.passphrase =
                                                Some(secrecy::SecretString::from(value))
                                        }
                                        _ => {}
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        Ok(())
    }

    fn is_blank_or_redacted(v: &Option<secrecy::SecretString>) -> bool {
        v.as_ref()
            .map(|s| {
                let raw = s.expose_secret();
                raw.is_empty() || raw == REDACTED
            })
            .unwrap_or(true)
    }

    async fn merge_sensitive_data(state: &AppState, config: &mut DbConnectionConfig) {
        if let Some(id) = config.id {
            if let Ok(mut db_config) = state.storage.get_connection(&id.to_string()).await {
                let incoming_has_new_password = !Self::is_blank_or_redacted(&config.password);
                tracing::debug!(
                    "merge_sensitive_data: loaded from storage, auth_enabled={:?}, incoming_has_new_password={}, stored_password_enc_present={}, stored_password_present={}",
                    config.auth_enabled,
                    incoming_has_new_password,
                    db_config.password_enc.is_some(),
                    db_config.password.is_some()
                );

                let decryption_key = state.get_decryption_key().await.ok();
                if let Some(ref key) = decryption_key {
                    let _ = Self::decrypt_connection(&mut db_config, key);
                }

                if config.auth_enabled == Some(false) {
                    config.password = None;
                    config.password_enc = None;
                    config.password_nonce = None;
                } else if incoming_has_new_password {
                    config.password_enc = None;
                    config.password_nonce = None;
                } else {
                    config.password = db_config.password;
                    if config.password.is_none() {
                        config.password_enc = db_config.password_enc;
                        config.password_nonce = db_config.password_nonce;
                    }
                }

                if let Some(ref mut incoming_ssh) = config.ssh_tunnel {
                    if let Some(ref db_ssh) = db_config.ssh_tunnel {
                        let keep_pw = Self::is_blank_or_redacted(&incoming_ssh.password);
                        let keep_pk = Self::is_blank_or_redacted(&incoming_ssh.private_key);
                        let keep_pp = Self::is_blank_or_redacted(&incoming_ssh.passphrase);

                        if keep_pw {
                            incoming_ssh.password = db_ssh.password.clone();
                        }
                        if keep_pk {
                            incoming_ssh.private_key = db_ssh.private_key.clone();
                        }
                        if keep_pp {
                            incoming_ssh.passphrase = db_ssh.passphrase.clone();
                        }

                        if keep_pw && keep_pk && keep_pp && decryption_key.is_none() {
                            config.ssh_enc = db_config.ssh_enc;
                            config.ssh_nonce = db_config.ssh_nonce;
                        }
                    }
                }

                if config.db_type == crate::db::DbType::Mongodb
                    && config
                        .auth_source
                        .as_ref()
                        .map(|s| s.is_empty())
                        .unwrap_or(true)
                {
                    if let Some(stored_auth_source) = db_config.auth_source {
                        if !stored_auth_source.is_empty() {
                            config.auth_source = Some(stored_auth_source);
                        }
                    }
                    if config
                        .auth_source
                        .as_ref()
                        .map(|s| s.is_empty())
                        .unwrap_or(true)
                    {
                        if let Some(db_name) =
                            config.database.as_deref().or(db_config.database.as_deref())
                        {
                            if !db_name.is_empty() {
                                if let Ok(Some(cred)) = state
                                    .storage
                                    .get_database_credential(&id.to_string(), db_name)
                                    .await
                                {
                                    if let Some(cred_auth_source) = cred.auth_source {
                                        if !cred_auth_source.is_empty() {
                                            config.auth_source = Some(cred_auth_source);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                tracing::debug!(
                    "merge_sensitive_data: after merge, final_password_present={}, final_password_enc_present={}",
                    config
                        .password
                        .as_ref()
                        .map(|p| !p.expose_secret().is_empty())
                        .unwrap_or(false),
                    config.password_enc.is_some()
                );
            }
        }
    }

    pub async fn save_connection(
        state: &AppState,
        mut config: DbConnectionConfig,
    ) -> AppResult<String> {
        tracing::debug!("Saving connection: {:?}", config.name);

        if config.db_type == crate::db::DbType::Redis {
            config.auth_enabled = Some(true);
        }
        let existing_id = config.id.map(|u| u.to_string());
        let incoming_has_new_password = !Self::is_blank_or_redacted(&config.password);
        Self::merge_sensitive_data(state, &mut config).await;
        if let Ok(key) = state.get_decryption_key().await {
            Self::encrypt_connection(&mut config, &key)?;
        }
        let saved_id = state.storage.save_connection(config.clone()).await?;
        if let Some(id) = existing_id {
            if config.db_type == crate::db::DbType::Mongodb {
                if let Some(ref db_name) = config.database {
                    if !db_name.is_empty()
                        && (incoming_has_new_password || config.auth_enabled == Some(false))
                    {
                        let _ = state.storage.delete_database_credential(&id, db_name).await;
                    }
                }
            }
            if state.get_connection(&id).await.is_ok() {
                let _ = state.remove_connection(&id).await;
            }
        }
        Ok(saved_id)
    }

    pub async fn export_connection(state: &AppState, id: &str, file_path: &str) -> AppResult<()> {
        let mut connection = state.storage.get_connection(id).await?;
        let unlocked = state.is_session_unlocked().await;
        if unlocked {
            if let Ok(key) = state.require_unlock().await {
                let _ = Self::decrypt_connection(&mut connection, &key);
            }
        } else {
            connection.strip_secrets();
        }
        let content = serde_json::to_string_pretty(&connection)?;
        tokio::fs::write(file_path, content).await?;
        Ok(())
    }

    pub async fn export_all_connections(state: &AppState, file_path: &str) -> AppResult<()> {
        let mut connections = state.storage.get_all_connections().await?;
        let unlocked = state.is_session_unlocked().await;
        for conn in connections.iter_mut() {
            if unlocked {
                if let Ok(key) = state.require_unlock().await {
                    let _ = Self::decrypt_connection(conn, &key);
                }
            } else {
                conn.strip_secrets();
            }
        }
        let content = serde_json::to_string_pretty(&connections)?;
        tokio::fs::write(file_path, content).await?;
        Ok(())
    }

    pub async fn import_connections(state: &AppState, file_path: &str) -> AppResult<Vec<String>> {
        let content = tokio::fs::read_to_string(file_path).await?;

        let mut connections: Vec<DbConnectionConfig> = serde_json::from_str(&content)
            .or_else(|_| {
                let single_conn: DbConnectionConfig =
                    serde_json::from_str(&content).map_err(|e| {
                        crate::error::AppError::Internal(format!("Failed to parse JSON: {}", e))
                    })?;
                Ok(vec![single_conn])
            })
            .map_err(|e: crate::error::AppError| e)?;

        let mut saved_ids = Vec::new();
        for conn in connections.iter_mut() {
            if let Ok(key) = state.require_unlock().await {
                Self::encrypt_connection(conn, &key)?;
            }
            let id = state.storage.save_connection(conn.clone()).await?;
            saved_ids.push(id.to_string());
        }
        Ok(saved_ids)
    }

    pub async fn import_payload(
        state: &AppState,
        mut config: DbConnectionConfig,
    ) -> AppResult<String> {
        let key = state.require_unlock().await?;
        let existing_id = config.id.map(|u| u.to_string());
        Self::merge_sensitive_data(state, &mut config).await;
        Self::encrypt_connection(&mut config, &key)?;
        let saved_id = state.storage.save_connection(config).await?;
        if let Some(id) = existing_id {
            if state.get_connection(&id).await.is_ok() {
                let _ = state.remove_connection(&id).await;
            }
        }
        Ok(saved_id)
    }

    pub async fn get_connections(state: &AppState) -> AppResult<Vec<DbConnectionConfig>> {
        tracing::debug!("Fetching all connections");
        let mut conns = state.storage.get_all_connections().await?;
        for conn in conns.iter_mut() {
            if conn.db_type == crate::db::DbType::Mongodb
                && conn
                    .auth_source
                    .as_ref()
                    .map(|s| s.is_empty())
                    .unwrap_or(true)
            {
                if let (Some(id), Some(ref db)) = (conn.id, &conn.database) {
                    if !db.is_empty() {
                        if let Ok(Some(cred)) = state
                            .storage
                            .get_database_credential(&id.to_string(), db)
                            .await
                        {
                            if let Some(auth_source) = cred.auth_source {
                                if !auth_source.is_empty() {
                                    conn.auth_source = Some(auth_source);
                                }
                            }
                        }
                    }
                }
            }
            conn.strip_secrets();
        }
        Ok(conns)
    }

    pub async fn get_connection(state: &AppState, id: &str) -> AppResult<DbConnectionConfig> {
        tracing::debug!("Fetching single connection config: {}", id);
        let mut conn = state.storage.get_connection(id).await?;
        if conn.db_type == crate::db::DbType::Mongodb
            && conn
                .auth_source
                .as_ref()
                .map(|s| s.is_empty())
                .unwrap_or(true)
        {
            if let Some(ref db) = conn.database {
                if !db.is_empty() {
                    if let Ok(Some(cred)) = state.storage.get_database_credential(id, db).await {
                        if let Some(auth_source) = cred.auth_source {
                            if !auth_source.is_empty() {
                                conn.auth_source = Some(auth_source);
                            }
                        }
                    }
                }
            }
        }
        conn.strip_secrets();
        Ok(conn)
    }

    pub async fn delete_connection(state: &AppState, id: &str) -> AppResult<()> {
        tracing::debug!("Deleting connection: {}", id);
        state.storage.delete_connection(id).await
    }

    pub async fn get_database_credential(
        state: &AppState,
        id: &str,
        database: &str,
    ) -> AppResult<Option<crate::models::DatabaseCredential>> {
        let mut cred = state.storage.get_database_credential(id, database).await?;
        if let Some(cred) = cred.as_mut() {
            cred.password = None;
            cred.password_enc = None;
            cred.password_nonce = None;
        }
        Ok(cred)
    }

    pub async fn save_database_credential(
        state: &AppState,
        id: &str,
        database: &str,
        user: &str,
        password: &str,
        auth_source: &str,
    ) -> AppResult<()> {
        let connection_id = uuid::Uuid::parse_str(id).map_err(|_| {
            crate::error::AppError::Validation(format!("Invalid connection id: {}", id))
        })?;

        let mut existing = state.storage.get_database_credential(id, database).await?;
        let keep_password = password.is_empty() || password == REDACTED;

        let mut cred = crate::models::DatabaseCredential {
            connection_id,
            database: database.to_string(),
            user: user.to_string(),
            password: if keep_password {
                None
            } else {
                Some(secrecy::SecretString::from(password.to_string()))
            },
            auth_source: if auth_source.is_empty() {
                None
            } else {
                Some(auth_source.to_string())
            },
            password_enc: None,
            password_nonce: None,
        };

        if keep_password {
            if let Some(existing) = existing.as_mut() {
                cred.password = existing.password.take();
                cred.password_enc = existing.password_enc.take();
                cred.password_nonce = existing.password_nonce.take();
            }
        } else if let Ok(key) = state.get_decryption_key().await {
            Self::encrypt_database_credential(&mut cred, &key)?;
        }

        state.storage.save_database_credential(&cred).await
    }

    pub async fn delete_database_credential(
        state: &AppState,
        id: &str,
        database: &str,
    ) -> AppResult<()> {
        state.storage.delete_database_credential(id, database).await
    }

    pub async fn apply_database_credential(
        state: &AppState,
        config: &mut DbConnectionConfig,
    ) -> AppResult<()> {
        if config.db_type != crate::db::DbType::Mongodb {
            return Ok(());
        }
        let Some(id) = config.id else {
            return Ok(());
        };
        let database = config.database.as_deref().unwrap_or_default();
        if database.is_empty() {
            return Ok(());
        }

        let mut cred = state
            .storage
            .get_database_credential(&id.to_string(), database)
            .await?;
        if let Some(cred) = cred.as_mut() {
            if let Ok(key) = state.get_decryption_key().await {
                let _ = Self::decrypt_database_credential(cred, &key);
            }
            let cred_has_password = cred
                .password
                .as_ref()
                .map(|p| !p.expose_secret().is_empty())
                .unwrap_or(false);
            if cred_has_password {
                config.user = cred.user.clone();
                config.password = cred.password.clone();
                config.auth_enabled = Some(true);
            }
            if let Some(ref auth_source) = cred.auth_source {
                if !auth_source.is_empty()
                    && config
                        .auth_source
                        .as_ref()
                        .map(|s| s.is_empty())
                        .unwrap_or(true)
                {
                    config.auth_source = Some(auth_source.clone());
                }
            }
            tracing::debug!(
                "Applying per-database credentials for {}@{} (auth_source={:?}, password_present={})",
                config.user,
                database,
                config.auth_source,
                config.password.is_some()
            );
        }
        Ok(())
    }

    pub async fn connect(state: &AppState, mut config: DbConnectionConfig) -> AppResult<String> {
        if config.db_type == crate::db::DbType::Redis {
            config.auth_enabled = Some(true);
        }

        let incoming_has_new_password = !Self::is_blank_or_redacted(&config.password);

        Self::merge_sensitive_data(state, &mut config).await;

        if !incoming_has_new_password {
            Self::apply_database_credential(state, &mut config).await?;
        } else if config.db_type == crate::db::DbType::Mongodb
            && config
                .auth_source
                .as_ref()
                .map(|s| s.is_empty())
                .unwrap_or(true)
        {
            if let (Some(id), Some(ref db)) = (config.id, &config.database) {
                if !db.is_empty() {
                    if let Ok(Some(cred)) = state
                        .storage
                        .get_database_credential(&id.to_string(), db)
                        .await
                    {
                        if let Some(auth_source) = cred.auth_source {
                            if !auth_source.is_empty() {
                                config.auth_source = Some(auth_source);
                            }
                        }
                    }
                }
            }
        }

        tracing::info!(
            "Attempting to connect to: {} ({:?})",
            config.name,
            config.db_type
        );

        let id_uuid = config.id.unwrap_or_else(Uuid::new_v4);
        let id = id_uuid.to_string();
        config.id = Some(id_uuid);

        let ssh_tunnel = if let Some(ref ssh_config) = config.ssh_tunnel {
            tracing::info!(
                "SSH Tunnel requested for connection. Opening tunnel to {}:{}",
                ssh_config.host,
                ssh_config.port
            );

            match crate::ssh::SshTunnel::open(
                ssh_config,
                &config.host,
                config.port,
                Some(id.clone()),
                state.known_hosts.clone(),
            )
            .await
            {
                Ok(tunnel) => {
                    config.port = tunnel.local_port;
                    Some(tunnel)
                }
                Err(e) => {
                    println!("[SSH] FAILED to open tunnel: {}", e);
                    tracing::error!("SSH Tunnel failed: {}", e);
                    return Err(e);
                }
            }
        } else {
            None
        };

        let url = ConnectionStringBuilder::build(&config)?;
        tracing::debug!("Connection string built: db_type={:?}, auth_enabled={:?}, password_present={}, user_present={}",
            config.db_type, config.auth_enabled,
            config.password.as_ref().map(|p| !p.expose_secret().is_empty()).unwrap_or(false),
            !config.user.is_empty()
        );

        let is_transactional = config.environment.to_lowercase() == "production";
        let pool_config: Option<PoolConfig> = (&config).into();

        tracing::debug!("Initializing driver for {:?}", config.db_type);

        let driver = match DriverFactory::create(
            config.db_type.clone(),
            &url,
            is_transactional,
            pool_config,
        )
        .await
        {
            Ok(d) => {
                tracing::info!("Driver created successfully and connection verified");
                d
            }
            Err(e) => {
                println!("[Database] FAILED to connect: {}", e);
                tracing::error!("Failed to create driver: {:?}", e);
                return Err(e);
            }
        };

        if is_transactional {
            if config.db_type != crate::db::DbType::Mongodb
                && config.db_type != crate::db::DbType::Redis
            {
                let begin_sql = match config.db_type {
                    crate::db::DbType::Postgres => "BEGIN",
                    crate::db::DbType::Mysql | crate::db::DbType::Mariadb => "START TRANSACTION",
                    crate::db::DbType::Sqlserver => "BEGIN TRANSACTION",
                    _ => "BEGIN",
                };
                driver.execute(begin_sql).await?;
                tracing::info!("Production transaction mode enabled for connection {}", id);
            } else {
                tracing::info!("Production transaction mode requested but skipped for {:?} (unsupported standard BEGIN)", config.db_type);
            }
        }

        let max_ttl = config.max_lifetime.map(|s| Duration::from_secs(s as u64));
        let metadata_cache_ttl =
            Duration::from_secs(config.metadata_cache_ttl.unwrap_or(300) as u64);

        state
            .add_connection(
                id.clone(),
                driver,
                ssh_tunnel,
                is_transactional,
                config.read_only.unwrap_or(false),
                max_ttl,
                metadata_cache_ttl,
            )
            .await;
        tracing::info!("Connection session established: {}", id);
        Ok(id)
    }

    pub async fn diagnose_connection(state: &AppState, id: &str) -> AppResult<serde_json::Value> {
        let mut config = state.storage.get_connection(id).await?;
        if let Ok(key) = state.get_decryption_key().await {
            Self::decrypt_connection(&mut config, &key)?;
        }
        let url = ConnectionStringBuilder::build(&config)?;

        let driver = DriverFactory::create(config.db_type, &url, false, None).await?;

        let dbs = driver.fetch_databases().await?;
        let schemas = driver.fetch_schemas().await?;

        Ok(serde_json::json!({
            "databases": dbs,
            "schemas": schemas
        }))
    }

    pub async fn switch_database(state: &AppState, id: &str, new_db: &str) -> AppResult<()> {
        let mut config = state.storage.get_connection(id).await?;
        if let Ok(key) = state.get_decryption_key().await {
            Self::decrypt_connection(&mut config, &key)?;
        }
        config.database = Some(new_db.to_string());

        Self::apply_database_credential(state, &mut config).await?;

        if config.ssh_tunnel.is_some() {
            let conns = state.connections.read().await;
            if let Some(session) = conns.get(id) {
                if let Some(ref tunnel) = session.ssh_tunnel {
                    config.port = tunnel.local_port;
                }
            }
        }

        let url = ConnectionStringBuilder::build(&config)?;
        let pool_config: Option<PoolConfig> = (&config).into();
        let driver = DriverFactory::create(config.db_type, &url, false, pool_config).await?;

        let max_ttl = config.max_lifetime.map(|s| Duration::from_secs(s as u64));
        let metadata_cache_ttl =
            Duration::from_secs(config.metadata_cache_ttl.unwrap_or(300) as u64);

        let old_driver = {
            let mut conns = state.connections.write().await;
            if let Some(mut session) = conns.remove(id) {
                let ssh_tunnel = session.ssh_tunnel.take();
                conns.insert(
                    id.to_string(),
                    crate::application::session_service::ConnectionSession::new(
                        driver,
                        ssh_tunnel,
                        false,
                        config.read_only.unwrap_or(false),
                        max_ttl,
                        metadata_cache_ttl,
                    ),
                );
                Some(session.driver)
            } else {
                None
            }
        };
        if let Some(d) = old_driver {
            let _ = d.close().await;
        }

        Ok(())
    }

    pub async fn reconnect(state: &AppState, id: &str) -> AppResult<String> {
        tracing::info!("Reconnecting session: {}", id);
        let _ = state.remove_connection(id).await;
        let mut config = state.storage.get_connection(id).await?;
        if let Ok(key) = state.get_decryption_key().await {
            Self::decrypt_connection(&mut config, &key)?;
        }
        Self::connect(state, config).await
    }

    pub async fn disconnect(state: &AppState, id: &str) -> AppResult<()> {
        state.remove_connection(id).await
    }

    pub async fn disconnect_all(state: &AppState) -> AppResult<()> {
        let ids: Vec<String> = {
            let conns = state.connections.read().await;
            conns.keys().cloned().collect()
        };
        for id in ids {
            let _ = state.remove_connection(&id).await;
        }
        Ok(())
    }
}
