# Tasks: Cloud app-database synchronisation (dbhub)

- **Spec:** `specs/cloud-app-db/spec.md`
- **Design:** `specs/cloud-app-db/design.md`

## Checklist

- [x] **T1** (R1, R3, AC1, AC3) — `cloud_config.rs`: `CloudConfig` struct, `load_or_default()`, atomic `save()`, defaults to local mode, malformed JSON falls back to local with a warning.
  - Files: `src-tauri/src/infrastructure/cloud_config.rs`, `src-tauri/src/models/cloud.rs`
  - Tests: `cloud_config::tests::defaults_to_local`, `cloud_config::tests::malformed_falls_back_to_local` (AC1, AC3)
- [x] **T2** (R2, R5, AC2, AC5) — `dbhub_client.rs`: `reqwest` client with pinned CA, typed error mapping, `health()`, `list()`, `download()`, `upload()`.
  - Files: `src-tauri/src/infrastructure/dbhub_client.rs`, `src-tauri/Cargo.toml` (no new deps)
  - Tests: `dbhub_client::tests::rejects_untrusted_certificate` (AC5)
- [x] **T3** (R3, R10, AC3, AC10) — Startup hook in `lib.rs` before `Storage::new`: conditional pull, bounded timeout, failure recorded and never fatal.
  - Files: `src-tauri/src/lib.rs`, `src-tauri/src/application/cloud_sync.rs`
  - Tests: `cloud_sync::tests::startup_pull_failure_keeps_local` (AC10)
- [x] **T4** (R4, AC4) — Token encryption with `cloud.key` (AES-256-GCM), `CloudConfigView` without token, redacted `Debug`.
  - Files: `src-tauri/src/infrastructure/cloud_config.rs`, `src-tauri/src/models/cloud.rs`
  - Tests: `cloud_config::tests::config_view_hides_token` (AC4)
- [x] **T5** (R6, R7, AC6, AC7) — Push pipeline with `VACUUM INTO` snapshot, optimistic concurrency, conflict mapping, debounce scheduler.
  - Files: `src-tauri/src/application/cloud_sync.rs`
  - Tests: `cloud_sync::tests::push_then_pull_roundtrip`, `cloud_sync::tests::stale_push_reports_conflict` (AC6, AC7)
- [x] **T6** (R6, AC6) — `cloud_commands.rs`: six IPC commands registered in `generate_handler!`.
  - Files: `src-tauri/src/presentation/tauri/cloud_commands.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/commands/mod.rs`
  - Tests: `cloud_commands::tests::config_roundtrip` (AC6)
- [x] **T7** (R8, R9, AC8, AC9) — Pull pipeline: backup, integrity verification, local-changes guard, `Busy` handling.
  - Files: `src-tauri/src/application/cloud_sync.rs`, `src-tauri/src/storage.rs`
  - Tests: `cloud_sync::tests::pull_creates_backup_and_rejects_truncated`, `cloud_sync::tests::pull_refused_when_local_changed` (AC8, AC9)
- [x] **T8** (R1, AC1) — Ensure no code path performs network I/O when `mode=local` (single guard in `cloud_sync`), verified by an unreachable `base_url` test.
  - Files: `src-tauri/src/application/cloud_sync.rs`
  - Tests: `cloud_sync::tests::local_mode_makes_no_requests` (AC1)
- [x] **T9** (R11, AC11) — Frontend: `cloud.service.ts`, "Cloud" tab in `SettingsPage.tsx`, status/conflict rendering, error surfaces.
  - Files: `frontend/src/services/cloud.service.ts`, `frontend/src/pages/SettingsPage.tsx`, `frontend/src/components/cloud/CloudSettingsPanel.tsx`, `frontend/src/types/cloud.ts`
  - Tests: `CloudSettingsPanel.test.tsx` (AC11)
- [x] **T10** — Documentation: `docs/agent-context/architecture.md` note about the cloud layer and the bootstrap ordering.
  - Files: `docs/agent-context/architecture.md`
- [x] **T11** (R12, AC12) — One-time token provisioning: `cloud.token` import before the database is opened, encrypted into `cloud.json`, provisioning file removed.
  - Files: `src-tauri/src/infrastructure/cloud_config.rs`, `src-tauri/src/application/cloud_sync.rs`
  - Tests: `cloud_config::tests::provisioned_token_imported_once` (AC12)

## Verification

- [x] All acceptance criteria (AC#) have a passing test.
- [x] `cd frontend && bun run lint && bunx tsc -b && bun run test`
- [x] `cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib --all-targets -- -D warnings && cargo test --lib`
- [x] `bun run specs:check`
