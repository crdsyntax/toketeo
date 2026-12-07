# Tasks: Credential encryption migration

- **Spec:** `specs/credential-encryption-migration/spec.md`
- **Design:** `specs/credential-encryption-migration/design.md`

## Checklist

- [x] **T1** (R2, R4, R7, R8, R9, AC1, AC3, AC6) — `CredentialMigrationReport` and `Storage::migrate_plaintext_credentials()`: key guard, candidate queries, per-row transaction, conditional update, aggregate report.
- [x] **T2** (R1, R5, R10, AC2, AC9) — Invoke the migration from `AppState::set_master_key` after `storage.set_master_key(key)`; no IPC, no frontend change.
- [x] **T3** (R2, R3, AC1, AC4, AC5) — Encrypt `connections.password`, `connection_database_credentials.password` and the secret fields of `connections.ssh` with `crypto::encrypt`, matching `ConnectionService::encrypt_connection` formats.
- [x] **T4** (R2, AC4) — Rewrite the `ssh` JSON without password/private_key/passphrase after a successful `ssh_enc` write; malformed JSON is left untouched and counted as failed.
- [x] **T5** (R6, AC7) — Emit a single aggregate `tracing::info!` from `Storage`; no secret, ciphertext or nonce in logs. The unlock path only warns on error.
- [x] **T6** (AC1–AC8) — Tests in `src-tauri/src/storage.rs`: requires key, idempotency, SSH + database credentials, malformed row, decrypt round-trip.

## Files

| Task | Files |
|------|-------|
| T1, T3, T4, T6 | `src-tauri/src/storage.rs` |
| T2, T5 | `src-tauri/src/state.rs` |
| T6 | `src-tauri/src/storage.rs` (test module) |

## Verification

- [x] `cd src-tauri && cargo fmt --all -- --check`
- [x] `cd src-tauri && cargo clippy --lib --all-targets -- -D warnings`
- [x] `cd src-tauri && cargo test --lib storage::tests::migration` (4 passed)
- [x] `bun run specs:check`
- [ ] Manual: copy an affected `toketeo.db`, unlock, confirm `password` is `NULL` and `password_enc` is not, then connect with the stored connection.
- [x] Review: `git diff --stat` shows no changes under `src-tauri/src/presentation/` or `frontend/src/`.
