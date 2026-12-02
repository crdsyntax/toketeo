# Design: Cloud app-database synchronisation (dbhub)

- **Spec:** `specs/cloud-app-db/spec.md`
- **Design ID:** DES-042

## Layering

| Layer | File | Responsibility |
|---|---|---|
| Presentation | `src-tauri/src/presentation/tauri/cloud_commands.rs` | Six thin `#[tauri::command]` handlers; argument validation only |
| Application | `src-tauri/src/application/cloud_sync.rs` | Mode resolution, push/pull orchestration, conflict policy, debounce scheduler |
| Infrastructure | `src-tauri/src/infrastructure/dbhub_client.rs` | HTTP client, TLS pinning, snapshot download/upload, response mapping |
| Infrastructure | `src-tauri/src/infrastructure/cloud_config.rs` | `cloud.json` read/write, `cloud.key` management, token encryption |
| Model | `src-tauri/src/models/cloud.rs` | `CloudConfig`, `CloudConfigView`, `CloudStatusView`, `CloudPushView`, `CloudPullView`, `CloudError` |

No SQL is added to `storage.rs`; the only interaction with the database file is at the filesystem level (`VACUUM INTO`, `fs::rename`), which keeps the sync layer independent from the storage engine (R2).

## Configuration

`<app_data_dir>/cloud.json` (0600):

```json
{
  "mode": "local",
  "base_url": "https://201.32.132.155:8443",
  "db_name": "toketeo.db",
  "auto_sync": false,
  "ca_pem_path": "<app_data_dir>/dbhub-ca.pem",
  "last_version": 0,
  "last_sha256": "",
  "last_local_sha256": "",
  "last_synced_at": "",
  "token_enc": null
}
```

`<app_data_dir>/cloud.key` (0600, 32 random bytes, generated on first token save) is the AES-256-GCM key for `token_enc`. The user master password cannot be used here: it is derived from a password hash stored inside `toketeo.db` and therefore unavailable before the database is opened (R3).

## One-time token provisioning

`<app_data_dir>/cloud.token` (0600) is consumed during bootstrap, before `cloud.json` is read for the pull decision: the token is encrypted with `cloud.key`, stored as `token_enc`, `cloud.json` is written atomically and only then is the provisioning file removed. This allows preconfiguring a machine without the UI (R12).

Rationale: a separate key file keeps the bootstrap path independent from both the database and the user's master password, at the cost of the same threat model already accepted for `master.key`-style files elsewhere in the ecosystem.

## Startup ordering

```
lib.rs setup()
  1. app_data_dir()
  2. CloudConfig::load_or_default()          // malformed → local mode + warning (E1, AC3)
  3. if mode == cloud && auto_sync:
         cloud_sync::pull_if_remote_newer()  // tokio::spawn_blocking, bounded 15 s
  4. Storage::new(<app_data_dir>/toketeo.db)  // unchanged signature
  5. manage(state), register commands
```

`pull_if_remote_newer` writes to a temporary file, verifies the SQLite header and `quick_check`, then performs the backup + rename. Any error is recorded in an `Arc<RwLock<Option<String>>>` consumed by `cloud_status` and never propagates to startup (R10).

## Push pipeline

1. Trigger: manual `cloud_push`, or debounce task after a write (5 s, coalesced).
2. `VACUUM INTO <app_data_dir>/.cloud-snapshot.db` — WAL-safe, no pool shutdown required (E6).
3. `PUT /v1/databases/toketeo.db` with `X-Db-Base-Version: last_version`.
4. `200` → persist `{last_version, last_sha256, last_synced_at, bytes}`.
5. `409` → return `CloudError::Conflict { remote_version }`; no local state change (R7).
6. Temporary snapshot file removed in all paths.

## Pull pipeline

1. `GET /v1/databases/toketeo.db` (ETag check first via `If-None-Match: last_sha256`).
2. `304` → update `last_synced_at`, done (E3).
3. `200` → stream to `.cloud-download.db`, verify magic + `quick_check`, compare `X-Db-Sha256`.
4. If `last_sha256 != current local sha256` and `force != true` → `CloudError::LocalChanges` (R9).
5. Move current `toketeo.db` to `toketeo.db.pre-pull-<epoch>`, `rename` the download into place, persist version/sha.

In WAL mode the pool must be closed before the rename; the application layer exposes `Storage::checkpoint_and_close()` (a new small method) or performs the pull during the startup window where no pool exists. Manual pulls from a running window require the same quiescence: the command returns `CloudError::Busy` if the pool has active connections, and the UI retries after the pool is dropped.

## Error model

`CloudError` (thiserror), serialized as a discriminated string for IPC:

| Variant | Origin |
|---|---|
| `NotConfigured` | no `base_url`/token |
| `Unauthorized` | 401/403 |
| `Conflict { remote_version }` | 409 |
| `LocalChanges` | local sha differs from `last_sha256` |
| `Integrity` | header/`quick_check`/sha mismatch |
| `Network { detail }` | transport, timeout, TLS |
| `Config { detail }` | unreadable `cloud.json`, missing CA |

No variant includes the token or the URL credentials.

## TLS

`reqwest::Client` built per operation with `.add_root_certificate(Certificate::from_pem(ca))` and `.tls_built_in_root_certs(false)`. Pinning to the private CA only (R5). `danger_accept_invalid_certs` is forbidden and the private CA is the sole trust anchor.

## Risks

| Risk | Mitigation |
|---|---|
| Pull with an open sqlx pool corrupts the file | Pull only at startup or with the pool quiescent; `Busy` error otherwise |
| `cloud.json` written while another process runs | Single-instance plugin already enforced (`lib.rs:32`) |
| Token leak through logs | `Debug` impl for `CloudConfig` redacts `token_enc`; logging is explicit field-by-field |
| Large snapshots blocking the runtime | `spawn_blocking` + streaming to disk |
| Legacy `data/app.db` confusion | Explicitly out of scope; the feature only touches `<app_data_dir>/toketeo.db` |
