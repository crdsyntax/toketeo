# Feature: Cloud app-database synchronisation (dbhub)

- **Spec ID:** SPEC-042
- **Slug:** `cloud-app-db`
- **Status:** Implemented
- **Owner:** @crdsyntax
- **Related issue:** —

## Summary

The application database (`<app_data_dir>/toketeo.db`) lives only on the machine where Toketeo runs. This feature adds an opt-in, local-first mirror to a self-hosted HTTPS snapshot hub (`dbhub`), so the same installation state (connections, query history, preferences) can be restored on any machine. Local storage remains the default and the working copy; the remote side is a versioned backup that is only contacted when the user enables cloud mode.

## Requirements

- **R1:** The default configuration is `mode = "local"`; with that value the application must not perform any network request related to this feature, even if a `base_url` and token are configured.
- **R2:** The application database path and driver stay unchanged (`sqlx` SQLite at `<app_data_dir>/toketeo.db`); the cloud layer must not replace the storage engine.
- **R3:** The cloud configuration is persisted in `<app_data_dir>/cloud.json` and must be readable before the database is opened, because an automatic pull replaces the database file prior to pool creation.
- **R4:** The bearer token is never stored in plaintext, never returned over IPC and never written to logs. Only `has_token: boolean` is exposed to the frontend.
- **R5:** TLS is validated against the pinned CA supplied in the configuration (`ca_pem_path`); certificate validation must never be disabled.
- **R6:** Manual operations `cloud_push` and `cloud_pull` exist, plus an optional automatic mode (`auto_sync`) that pulls once at startup and pushes after writes with a debounce of at least 5 seconds.
- **R7:** A push uses optimistic concurrency (`X-Db-Base-Version`); a `409` response is surfaced to the UI as a conflict containing the remote version, and never overwrites remote data silently.
- **R8:** A pull creates a backup of the current local database (`toketeo.db.pre-pull-<epoch>`) before replacing it, and aborts without touching the local file if the integrity of the downloaded snapshot cannot be verified.
- **R9:** A pull is refused when the local database changed since the last successful sync (`last_sha256` mismatch), requiring an explicit push or an explicit force.
- **R10:** Network failures never block application startup; the local database is opened normally and the error is reported in the cloud status.
- **R11:** The UI exposes a "Cloud" tab inside the existing Settings screen with mode selector, server URL, token field, connection test, automatic sync toggle, upload/download actions and the last synchronisation result.
- **R12:** One-time provisioning is supported without the UI: if `<app_data_dir>/cloud.token` exists (0600) at startup, its content is encrypted with the `cloud.key` key, persisted as `token_enc` in `cloud.json` and the provisioning file is deleted. The import happens before the database is opened and never stores the token in plaintext.

## Acceptance Criteria

- **AC1** (R1): With `mode=local`, launching the app performs zero requests to `base_url` (verified by pointing `base_url` at an unreachable host and asserting normal startup and empty cloud status).
- **AC2** (R2): With cloud mode enabled, `Storage::new` still opens a local file path and all existing storage tests pass unchanged.
- **AC3** (R3): `cloud.json` is read and validated before `Storage::new` is called; a malformed file falls back to local mode instead of aborting startup.
- **AC4** (R4): `cloud_get_config` returns no token; the serialized payload contains no token substring; logs contain no token substring.
- **AC5** (R5): A snapshot request against a server presenting a certificate not signed by the pinned CA fails with a controlled error and no request body is sent.
- **AC6** (R6): `cloud_push` increments the remote version; `cloud_pull` restores the exact `sha256` that was pushed.
- **AC7** (R7): A push with a stale base version returns a conflict including the remote version and leaves the remote snapshot unchanged.
- **AC8** (R8): A pull creates the `.pre-pull-<epoch>` backup; a truncated or non-SQLite download leaves the local file byte-identical.
- **AC9** (R9): A pull after local writes without a push is refused with a conflict error.
- **AC10** (R10): With the server unreachable at startup and `auto_sync=true`, the app opens normally and reports the failure in `cloud_status`.
- **AC11** (R11): The Settings screen shows the Cloud tab, defaults to Local, and displays success and error states for each action.
- **AC12** (R12): A `cloud.token` file present at startup is imported once into `token_enc`, the file is removed, and neither `cloud.json` nor the IPC views contain the plaintext token.

## Contracts / Interfaces

Tauri commands (registered in `src-tauri/src/lib.rs`):

| Command | Args | Returns |
|---|---|---|
| `cloud_get_config` | — | `CloudConfigView { mode, baseUrl, dbName, autoSync, hasToken, caPemPath, lastVersion, lastSha256, lastSyncedAt }` |
| `cloud_set_config` | `config`, `token?`, `clearToken?` | `CloudConfigView` |
| `cloud_status` | — | `CloudStatusView { mode, localVersion, remoteVersion, localSha256, remoteSha256, lastSyncedAt, pendingChanges, lastError? }` |
| `cloud_test` | — | `CloudTestView { ok, service, remoteVersion, latencyMs }` |
| `cloud_push` | `force?` | `CloudPushView { version, sha256, bytes }` |
| `cloud_pull` | `force?` | `CloudPullView { version, sha256, backupPath }` |

Remote API (`dbhub` v1): `GET /v1/health`, `GET /v1/databases`, `GET /v1/databases/<name>`, `PUT /v1/databases/<name>` with `X-Db-Base-Version`.

## Edge Cases

- **E1:** `cloud.json` missing → defaults to local mode, created on first save.
- **E2:** `ca_pem_path` points to a missing file → every cloud operation fails with a configuration error; local mode still works.
- **E3:** The server returns `304 Not Modified` → treated as a no-op, `last_synced_at` updated.
- **E4:** The remote database does not exist yet → `cloud_pull` reports `404` and offers push instead.
- **E5:** The app is closed while an automatic push is pending → the debounce is cancelled; the next successful push sends the full snapshot.
- **E6:** The local database is in WAL mode with an open pool during push → the snapshot is produced with `VACUUM INTO` into a temporary file, never by copying `toketeo.db` alone.
- **E7:** Two machines push concurrently → the second receives `409` and must pull before pushing again.
- **E8:** A `cloud.token` provisioning file survives a failed import → it is only removed after `cloud.json` was written successfully, so the next startup retries.

## Non-Functional Requirements

- Snapshot operations must not block the UI thread; Rust commands run on the async runtime.
- Maximum accepted snapshot size: 512 MiB (server-side limit); client aborts earlier with a clear error.
- No new runtime dependency beyond `reqwest` (already present) and `tokio` (already present).
- Compatibility: Linux, macOS and Windows; paths resolved through Tauri's `app_data_dir`.

## Out of Scope

- Live remote SQLite (libSQL/sqld) or replacing `sqlx`.
- Multi-database or per-connection synchronisation of user databases (only `toketeo.db`).
- Conflict resolution beyond abort-and-report.
- Migrating the legacy, gitignored `data/app.db` (it is not the application database).

## Traceability

| Requirement | Tasks | Tests |
|-------------|-------|-------|
| R1 | T1, T8 | `cloud_sync::tests::local_mode_makes_no_requests` (AC1) |
| R2 | T2 | existing `storage` tests (AC2) |
| R3 | T1, T3 | `cloud_config::tests::malformed_falls_back_to_local` (AC3) |
| R4 | T4 | `cloud_config::tests::config_view_hides_token` (AC4) |
| R5 | T2 | `dbhub_client::tests::rejects_untrusted_certificate` (AC5) |
| R6 | T5, T6 | `cloud_sync::tests::push_then_pull_roundtrip` (AC6) |
| R7 | T5 | `cloud_sync::tests::stale_push_reports_conflict` (AC7) |
| R8 | T7 | `cloud_sync::tests::pull_creates_backup_and_rejects_truncated` (AC8) |
| R9 | T7 | `cloud_sync::tests::pull_refused_when_local_changed` (AC9) |
| R10 | T3 | `cloud_sync::tests::startup_pull_failure_keeps_local` (AC10) |
| R11 | T9 | `CloudSettingsPanel.test.tsx` (AC11) |
| R12 | T11 | `cloud_config::tests::provisioned_token_imported_once` (AC12) |
