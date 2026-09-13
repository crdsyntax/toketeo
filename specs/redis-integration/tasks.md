# Tasks: Redis Integration

- **Spec:** `specs/redis-integration/spec.md`
- **Design:** `specs/redis-integration/design.md`

## Checklist

- [ ] **T1** (R1) — Add `DbType::Redis` and its `Display` arm.
  - Files: `src-tauri/src/db/mod.rs`
  - Tests: `db::tests::redis_db_type` (AC1)
- [ ] **T2** (R3, R4) — Implement `DbDriver` metadata methods (databases, namespaces, empty relational metadata).
  - Files: `src-tauri/src/db/redis.rs`
  - Tests: `db::redis::tests::{metadata, namespaces, relational_metadata_empty}` (AC3, AC4)
- [ ] **T3** (R6) — Implement `CapabilityProvider`.
  - Files: `src-tauri/src/db/redis.rs`
  - Tests: `db::redis::tests::capabilities` (AC6)
- [ ] **T4** (R3, R5, R7, R14, R15) — Implement `execute()`, `DataReader`, `DataWriter`, value conversion, destructive guard, isolated pool.
  - Files: `src-tauri/src/db/redis.rs`
  - Tests: `db::redis::tests::{execute_columns, reader_writer, destructive_guard, isolated_pool}` (AC5, AC9, AC10)
- [ ] **T5** (R3) — Add `fred = "9"` dependency.
  - Files: `src-tauri/Cargo.toml`
- [ ] **T6** (R2) — Connection string builder for `redis://`.
  - Files: `src-tauri/src/infrastructure/database/connection_string_builder.rs`
  - Tests: `connection_string_builder::tests::redis_url` (AC2)
- [ ] **T7** (R8) — Skip transactions for Redis.
  - Files: `src-tauri/src/state.rs`, `src-tauri/src/application/connection_service.rs`
  - Tests: `state::tests::redis_skip_tx` (AC7)
- [ ] **T8** (R8, R9, R14) — Driver factory arm, PING connection test, explorer context + hidden tabs, destructive confirmation.
  - Files: `src-tauri/src/infrastructure/drivers/driver_factory.rs`, `src-tauri/src/presentation/tauri/commands.rs`, `src-tauri/src/application/explorer_service.rs`
  - Tests: `commands::tests::redis_ping`, `explorer::tests::redis_hides_tabs` (AC7, AC8, AC9)
- [ ] **T9** (R6) — Add `UpsertStrategy::Hset`.
  - Files: `src-tauri/src/models/sync.rs`
- [ ] **T10** (R1, R10) — Frontend `DatabaseType.REDIS` enum.
  - Files: `frontend/src/types/database.ts`
  - Tests: `types::database::redis_enum` (AC1)
- [ ] **T11** (R10) — Connection wizard Redis step (fields, color, default port).
  - Files: `frontend/src/components/connections/ConnectionWizard.tsx`
  - Tests: `ConnectionWizard::redis_step` (AC1)
- [ ] **T12** (R10) — Sidebar color/icon for Redis.
  - Files: `frontend/src/components/connections/ConnectionsSidebar.tsx`
- [ ] **T13** (R12) — Redis Monaco language definition.
  - Files: `frontend/src/lib/redisLanguage.ts`
  - Tests: `redisLanguage::tokenize`
- [ ] **T14** (R11, R12) — Redis mode in data browser and query editor (SCAN pattern, dynamic columns, labels).
  - Files: `frontend/src/components/explorer/tabs/DataTab.tsx`, `frontend/src/hooks/useQueryEditor.ts`, `frontend/src/components/query/panels/SqlEditorPanel.tsx`
  - Tests: `DataTab::redis_mode` (AC8), `redisLanguage::tokenize`
- [ ] **T15** (R13) — Frontend schema service functions.
  - Files: `frontend/src/services/schema.service.ts`
  - Tests: `schema.service::redis_functions`

## Verification

- [ ] All acceptance criteria (AC#) have a passing test.
- [ ] `cd frontend && bun run lint && bunx tsc -b && bun run test`
- [ ] `cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib --all-targets -- -D warnings && cargo test --lib`
- [ ] `bun run specs:check`
