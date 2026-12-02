#![allow(clippy::double_must_use)]
#![allow(clippy::incompatible_msrv)]

pub mod application;
pub mod commands;
pub mod db;
pub mod error;
pub mod infrastructure;
pub mod models;
pub mod presentation;
pub mod ssh;
pub mod state;
pub mod storage;

use infrastructure::scheduler::job_engine::JobEngine;
use state::AppState;
use std::fs;
use std::sync::Arc;
use storage::Storage;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info,sqlx=off")),
        )
        .init();

    tracing::info!("Starting Toketeo Backend...");

    #[cfg(desktop)]
    let builder =
        tauri::Builder::default().plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }));
    #[cfg(not(desktop))]
    let builder = tauri::Builder::default();

    builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_log::Builder::default().skip_logger().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            let app_handle = app.handle();
            let _ = crate::ssh::APP_HANDLE.set(app_handle.clone());
            let app_dir = app_handle
                .path()
                .app_data_dir()
                .map_err(|e| format!("Failed to get app data dir: {}", e))?;

            if !app_dir.exists() {
                fs::create_dir_all(&app_dir)
                    .map_err(|e| format!("Failed to create app data dir: {}", e))?;
            }

            let db_path = app_dir.join("toketeo.db");

            // Cloud configuration is read before the database is opened so an
            // automatic pull can replace the file prior to pool creation.
            let cloud = tauri::async_runtime::block_on(
                crate::application::cloud_sync::CloudSync::bootstrap(app_dir.clone()),
            );
            let cloud_for_state = cloud.clone();
            app.manage(cloud);

            let storage = tauri::async_runtime::block_on(async {
                if !db_path.exists() {
                    fs::File::create(&db_path)
                        .map_err(|e| format!("Failed to create db file: {}", e))?;
                }
                Storage::new(db_path)
                    .await
                    .map_err(|e| format!("Failed to initialize storage: {}", e))
            })?;

            let state = tauri::async_runtime::block_on(AppState::new(storage));
            state.set_cloud_sync(cloud_for_state);
            let known_hosts = state.known_hosts.clone();
            let storage_arc = state.storage.clone();

            let knowledge_storage = storage_arc.clone();
            let knowledge_vectors = Arc::clone(&state.knowledge_vectors);
            tauri::async_runtime::spawn(async move {
                use crate::application::assistant::knowledge::{
                    embeddings::{build_semantic_document, kind_of},
                    EmbeddingProvider, KnowledgeEngine,
                };
                if let Ok(removed) = KnowledgeEngine::purge_tool_cases(&knowledge_storage).await {
                    if removed > 0 {
                        tracing::info!("Purged {removed} polluted tool-result knowledge cases");
                    }
                }

                let configs = knowledge_storage
                    .load_provider_configs()
                    .await
                    .unwrap_or_default();
                let provider = configs.first().and_then(EmbeddingProvider::from_config);
                if let Some(provider) = provider {
                    loop {
                        let Ok(pending) =
                            knowledge_storage.list_knowledge_without_embedding(32).await
                        else {
                            break;
                        };
                        if pending.is_empty() {
                            break;
                        }
                        let docs: Vec<String> = pending
                            .iter()
                            .map(build_semantic_document)
                            .collect();
                        if let Ok(vectors) = provider.embed(docs).await {
                            for (case, vector) in pending.iter().zip(vectors) {
                                let _ = knowledge_storage
                                    .upsert_knowledge_embedding(
                                        &case.id,
                                        kind_of(case).as_str(),
                                        &vector,
                                    )
                                    .await;
                            }
                        } else {
                            tracing::info!("Embedding provider unavailable; skipping knowledge backfill");
                            break;
                        }
                    }
                }

                match knowledge_storage.list_knowledge_embeddings().await {
                    Ok(rows) => {
                        let entries = rows.into_iter().map(|(id, kind, v)| {
                            (id, crate::application::assistant::knowledge::embeddings::KnowledgeKind::parse(&kind), v)
                        }).collect();
                        knowledge_vectors.replace_all(entries);
                    }
                    Err(e) => tracing::warn!("Failed to load knowledge embeddings: {e}"),
                }
            });

            app.manage(state);

            let mut engine = Arc::new(JobEngine::new(storage_arc.clone(), known_hosts));
            Arc::get_mut(&mut engine)
                .unwrap()
                .set_app_handle(app.handle().clone());

            {
                let state_handle = app.state::<AppState>();
                let mut job_engine_guard =
                    tauri::async_runtime::block_on(state_handle.job_engine.write());
                *job_engine_guard = Some(engine.clone());
            }

            engine.clone().start();

            crate::application::session_service::SessionService::spawn_cleanup_task(
                app.handle().clone(),
                std::time::Duration::from_secs(60),
                std::time::Duration::from_secs(1800),
            );

            if let Some(window) = app.get_webview_window("main") {
                let icon_bytes = include_bytes!("../icons/128x128.png");
                let img = image::load_from_memory(icon_bytes)
                    .map_err(|e| format!("Failed to load window icon: {}", e))?;
                let rgba = img.to_rgba8();
                let (w, h) = rgba.dimensions();
                let icon = tauri::image::Image::new_owned(rgba.into_raw(), w, h);
                window.set_icon(icon).ok();
            }

            #[cfg(any(target_os = "linux", all(debug_assertions, windows)))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(e) = app.deep_link().register_all() {
                    tracing::warn!("Failed to register deep-link schemes: {}", e);
                }
            }

            {
                use tauri_plugin_deep_link::DeepLinkExt;
                let handle = app.handle().clone();
                if let Ok(Some(urls)) = app.deep_link().get_current() {
                    for url in urls {
                        crate::application::handoff::handle_url(handle.clone(), url.to_string());
                    }
                }
                let handle_for_event = app.handle().clone();
                app.deep_link().on_open_url(move |event| {
                    for url in event.urls() {
                        crate::application::handoff::handle_url(
                            handle_for_event.clone(),
                            url.to_string(),
                        );
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::connect,
            commands::reconnect_connection,
            commands::disconnect,
            commands::disconnect_all,
            commands::execute_query,
            commands::run_script,
            commands::script_respond,
            commands::cancel_script,
            commands::monitor_process_list,
            commands::monitor_slow_queries,
            commands::monitor_innodb_status,
            commands::monitor_kill_process,
            commands::update_cell,
            commands::get_schemas,
            commands::get_tables,
            commands::get_views,
            commands::get_procedures,
            commands::get_triggers,
            commands::get_functions,
            commands::get_columns,
            commands::get_indexes,
            commands::get_foreign_keys,
            commands::clear_metadata_cache,
            commands::get_referenced_by_keys,
            commands::generate_safe_delete_sql,
            commands::get_constraints,
            commands::get_ddl,
            commands::update_ddl,
            commands::commit_transaction,
            commands::rollback_transaction,
            commands::get_parameters,
            commands::execute_explorer,
            commands::edit_column,
            commands::drop_column,
            commands::drop_index,
            commands::rename_index,
            commands::drop_foreign_key,
            commands::rename_foreign_key,
            commands::drop_constraint,
            commands::truncate_tables,
            commands::switch_schema,
            commands::export_connection,
            commands::export_all_connections,
            commands::import_connections,
            commands::export_connection_dialog,
            commands::export_all_connections_dialog,
            commands::import_connections_dialog,
            commands::open_file_dialog,
            commands::save_file_dialog,
            commands::save_png_dialog,
            commands::select_folder_dialog,
            commands::check_master_password_exists,
            commands::create_master_password,
            commands::unlock_session,
            commands::lock_session,
            commands::lock_secrets,
            commands::is_secrets_blocked,
            commands::change_master_password,
            commands::generate_recovery_code,
            commands::is_recovery_code_set,
            commands::recover_master_password,
            commands::is_session_unlocked,
            commands::is_windows_hello_available,
            commands::store_master_in_keyring,
            commands::is_master_in_keyring,
            commands::remove_master_from_keyring,
            commands::unlock_with_windows_hello,
            commands::is_totp_available,
            commands::generate_totp_setup,
            commands::verify_and_enable_totp,
            commands::is_totp_enabled,
            commands::unlock_with_totp,
            commands::disable_totp,
            commands::save_connection,
            commands::get_connections,
            commands::get_connection,
            commands::delete_connection,
            commands::get_database_credential,
            commands::save_database_credential,
            commands::delete_database_credential,
            commands::get_databases,
            commands::diagnose_connection,
            commands::switch_database,
            commands::get_audit_logs,
            commands::generate_sql,
            commands::generate_model,
            commands::get_db_type,
            commands::get_mongo_structure,
            commands::get_table_sizes,
            commands::get_schema_diagram_data,
            commands::open_in_file_manager,
            commands::dump_schema_dialog,
            commands::pick_and_parse_dump_file,
            commands::restore_database_selected,
            commands::create_scheduled_job,
            commands::update_scheduled_job,
            commands::delete_scheduled_job,
            commands::get_scheduled_jobs,
            commands::run_job_now,
            commands::stop_job_now,
            commands::scheduler_get_databases,
            commands::scheduler_get_tables,
            commands::start_sync,
            commands::save_sync_pipeline,
            commands::list_sync_pipelines,
            commands::get_sync_pipeline,
            commands::delete_sync_pipeline,
            commands::validate_sync_pipeline,
            commands::validate_sync_config,
            commands::list_sync_runs,
            commands::get_sync_run,
            commands::list_sync_batches,
            commands::list_sync_row_errors,
            commands::get_checkpoint,
            commands::clear_sync_checkpoints,
            commands::pause_sync,
            commands::resume_sync,
            commands::cancel_sync,
            commands::get_table_preview,
            commands::create_database,
            commands::drop_database,
            commands::create_schema,
            commands::drop_schema,
            commands::create_collection,
            commands::mongo_backup_database,
            commands::mongo_restore_database,
            commands::save_diagram,
            commands::get_diagram,
            commands::list_diagrams,
            commands::delete_diagram,
            commands::get_character,
            commands::save_character,
            commands::compare_schemas,
            commands::compare_data,
            commands::generate_sync_script,
            commands::pause_compare,
            commands::resume_compare,
            commands::cancel_compare,
            commands::save_compare_session,
            commands::get_compare_sessions,
            commands::load_compare_session,
            commands::delete_compare_session,
            commands::save_assistant_messages,
            commands::load_assistant_messages,
            commands::clear_assistant_messages,
            commands::update_assistant_feedback,
            commands::assistant_chat,
            commands::assistant_fix_sql,
            commands::assistant_get_providers,
            commands::assistant_get_models,
            commands::assistant_test_provider,
            commands::assistant_save_provider_config,
            commands::assistant_get_provider_configs,
            commands::assistant_get_provider_config,
            commands::assistant_delete_provider_config,
            commands::save_query_history,
            commands::load_query_history,
            commands::clear_query_history,
            commands::search_similar_queries,
            commands::assistant_search_knowledge,
            commands::assistant_list_knowledge,
            commands::assistant_toggle_knowledge_favorite,
            commands::assistant_record_case,
            commands::assistant_record_error,
            commands::assistant_knowledge_index_stats,
            commands::assistant_record_feedback,
            commands::assistant_get_preferences,
            commands::assistant_set_preference,
            commands::assistant_list_tools,
            commands::assistant_execute_tool,
            commands::assistant_get_recommendations,
            commands::parse_sql_flow,
            commands::get_sql_schema_flow_data,
            commands::handoff_status,
            commands::cloud_get_config,
            commands::cloud_set_config,
            commands::cloud_status,
            commands::cloud_test,
            commands::cloud_push,
            commands::cloud_pull,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
