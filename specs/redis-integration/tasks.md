# Tasks: Redis Integration

- **Spec:** `specs/redis-integration/spec.md`
- **Design:** `specs/redis-integration/design.md`

## Checklist

- [x] **T1** (R1) — `DbType::Redis` and its `Display` arm.
  - Files: `src-tauri/src/db/mod.rs`
  - Tests: `db::redis::tests::redis_db_type_display` (AC1)
- [x] **T2** (R3, R4) — `DbDriver` metadata methods (databases, namespaces, empty relational metadata).
  - Files: `src-tauri/src/db/redis.rs`
  - Tests: `db::redis::tests::namespaces_use_segment_before_colon` (AC4); AC3 integration pending in T17
- [x] **T3** (R6) — `CapabilityProvider`.
  - Files: `src-tauri/src/db/redis.rs`
  - Tests: `db::redis::tests::capabilities_match_spec` (AC6)
- [x] **T4** (R3, R5, R7, R14, R15) — `execute()`, `DataReader`, `DataWriter`, value conversion, destructive guard, isolated pool.
  - Files: `src-tauri/src/db/redis.rs`
  - Tests: `db::redis::tests::converts_scalar_values`, `parses_quoted_commands`; AC5/AC9/AC10 integration pending in T17
- [x] **T5** (R3) — `fred = "9"` dependency.
  - Files: `src-tauri/Cargo.toml`
- [x] **T6** (R2) — Connection string builder for `redis://`.
  - Files: `src-tauri/src/infrastructure/database/connection_string_builder.rs`
  - Tests: `connection_string_builder::tests::test_build_redis_url`, `db::redis::tests::extracts_database_from_url` (AC2)
- [x] **T7** (R8) — Skip transactions for Redis.
  - Files: `src-tauri/src/state.rs`, `src-tauri/src/application/connection_service.rs`
- [x] **T8** (R8, R9, R14) — Driver factory arm, PING connection test, explorer context + hidden tabs, destructive guard.
  - Files: `src-tauri/src/infrastructure/drivers/driver_factory.rs`, `src-tauri/src/presentation/tauri/commands.rs`, `src-tauri/src/application/explorer_service.rs`
  - Verification: AC7/AC8/AC9 integration pending in T17
- [x] **T9** (R6) — `UpsertStrategy::Hset`.
  - Files: `src-tauri/src/models/sync.rs`
- [x] **T10** (R1, R10) — Frontend `DatabaseType.REDIS` enum.
  - Files: `frontend/src/types/database.ts`
- [x] **T11** (R10) — Connection wizard Redis step (fields, color, default port).
  - Files: `frontend/src/components/connections/ConnectionWizard.tsx`, `frontend/src/components/connections/ConnectionModal.tsx`
- [x] **T12** (R10) — Sidebar color/icon for Redis.
  - Files: `frontend/src/components/connections/ConnectionsSidebar.tsx`
- [x] **T13** (R12) — Redis CodeMirror language (commands, options, strings, numbers, comments) and autocomplete.
  - Files: `frontend/src/lib/editor/redisLanguage.ts`, `frontend/src/lib/editor/completions.ts`, `frontend/src/components/editor/SqlCodeEditor.tsx`
  - Tests: `frontend/src/lib/editor/redisLanguage.test.ts`
- [x] **T14** (R11, R12) — Redis mode in the data browser and query editor (SCAN pattern, dynamic columns, "Redis Command" label).
  - Files: `frontend/src/components/explorer/tabs/RedisDataTab.tsx`, `frontend/src/components/query/panels/SqlEditorPanel.tsx`
- [x] **T15** (R13) — Withdrawn: the UI uses the generic `SCAN`/command execution path; `RedisWizardStep.tsx` (unused) was removed.
- [x] **T16** (AC1, AC2, AC4, AC6) — Driver unit tests that run without a Redis server.
  - Files: `src-tauri/src/db/redis.rs`, `src-tauri/src/infrastructure/database/connection_string_builder.rs`
- [ ] **T17** (AC3, AC5, AC7, AC8, AC9, AC10) — Integration tests against a real Redis instance (CI service container or `REDIS_TEST_URL`).
  - Files: `src-tauri/src/db/redis.rs` (integration test module), `.github/workflows/ci.yml` (service)

## Verification

- [ ] All acceptance criteria (AC#) have a passing test (AC3/AC5/AC7/AC8/AC9/AC10 blocked by T17).
- [x] `cd frontend && bun run lint && bunx tsc -b && bun run test`
- [x] `cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib --all-targets -- -D warnings && cargo test --lib`
- [x] `bun run specs:check`
