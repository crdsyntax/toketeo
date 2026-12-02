use crate::application::cloud_sync::CloudSync;
use crate::models::cloud::{
    CloudConfigUpdate, CloudConfigView, CloudError, CloudPullView, CloudPushView, CloudStatusView,
    CloudTestView,
};
use crate::state::AppState;
use std::time::Duration;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn cloud_get_config(cloud: State<'_, CloudSync>) -> Result<CloudConfigView, CloudError> {
    Ok(cloud.config_view().await)
}

#[tauri::command]
pub async fn cloud_set_config(
    cloud: State<'_, CloudSync>,
    config: CloudConfigUpdate,
    token: Option<String>,
    clear_token: Option<bool>,
) -> Result<CloudConfigView, CloudError> {
    cloud
        .update_config(config, token, clear_token.unwrap_or(false))
        .await
}

#[tauri::command]
pub async fn cloud_status(cloud: State<'_, CloudSync>) -> Result<CloudStatusView, CloudError> {
    Ok(cloud.status().await)
}

#[tauri::command]
pub async fn cloud_test(cloud: State<'_, CloudSync>) -> Result<CloudTestView, CloudError> {
    cloud.test().await
}

#[tauri::command]
pub async fn cloud_push(
    cloud: State<'_, CloudSync>,
    force: Option<bool>,
) -> Result<CloudPushView, CloudError> {
    cloud.push(force.unwrap_or(false)).await
}

#[tauri::command]
pub async fn cloud_pull(
    cloud: State<'_, CloudSync>,
    state: State<'_, AppState>,
    app: AppHandle,
    force: Option<bool>,
) -> Result<CloudPullView, CloudError> {
    let view = cloud
        .pull(force.unwrap_or(false), Some(state.storage.as_ref()))
        .await?;

    // The snapshot replaced the file under a live pool. Restart so the pool is
    // recreated against the restored database instead of the previous inode.
    if !view.backup_path.is_empty() {
        let handle = app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(1500)).await;
            handle.restart();
        });
    }

    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::cloud::CloudConfig;
    use std::path::PathBuf;
    use uuid::Uuid;

    fn test_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("toketeo_cloud_cmd_{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn config_roundtrip() {
        // AC6 (IPC contract): settings roundtrip through the application layer
        // and the token is only reported as a boolean.
        let dir = test_dir();
        let config = CloudConfig::default_for(&dir);
        let sync = CloudSync::new(dir, config, None);

        let update = CloudConfigUpdate {
            mode: crate::models::cloud::CloudMode::Cloud,
            base_url: Some("https://cloud.example.test:8443/".to_string()),
            db_name: Some("toketeo.db".to_string()),
            auto_sync: Some(true),
            ca_pem_path: None,
        };
        let view = sync
            .update_config(update, Some("roundtrip-token".to_string()), false)
            .await
            .unwrap();
        assert!(view.has_token);
        assert!(view.auto_sync);
        assert_eq!(view.base_url, "https://cloud.example.test:8443");
        assert!(!serde_json::to_string(&view)
            .unwrap()
            .contains("roundtrip-token"));

        let update = CloudConfigUpdate {
            mode: crate::models::cloud::CloudMode::Local,
            base_url: None,
            db_name: None,
            auto_sync: None,
            ca_pem_path: None,
        };
        let view = sync.update_config(update, None, true).await.unwrap();
        assert!(!view.has_token);
        assert_eq!(view.mode, crate::models::cloud::CloudMode::Local);
    }
}
