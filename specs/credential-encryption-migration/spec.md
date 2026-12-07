# Feature: Credential encryption migration

- **Spec ID:** SPEC-043
- **Slug:** `credential-encryption-migration`
- **Status:** Implemented
- **Owner:** @crdsyntax
- **Related issue:** —

## Summary

Connection secrets are encrypted only on the save path (`ConnectionService::save_connection`) when a session key is available. Rows created before encryption was introduced, or saved while the session was locked, keep plaintext values in `connections.password`, `connection_database_credentials.password` and the `connections.ssh` JSON. This feature adds an idempotent migration that runs after unlock and moves those secrets to the existing `*_enc` / `*_nonce` columns, leaving no plaintext at rest.

## Requirements

- **R1:** The migration runs after a successful unlock, inside the `AppState::set_master_key` flow, once per unlock. It never runs before a key is available.
- **R2:** Scope is limited to `connections.password`, `connections.ssh` (password, private key, passphrase) and `connection_database_credentials.password`.
- **R3:** Encryption uses AES-256-GCM through `crypto::encrypt` with the session master key and the exact payload formats already used by `ConnectionService::encrypt_connection` (`ciphertext` + 12-byte nonce; SSH as JSON `Vec<(String, String)>`).
- **R4:** Each row is updated inside a transaction. Plaintext is set to `NULL` only after the encrypted columns are written successfully.
- **R5:** When no master key is available the migration performs no write and returns a zero report.
- **R6:** Secrets never appear in logs, errors or audit entries. Only aggregate counts are reported.
- **R7:** The migration is idempotent: a second execution updates zero rows.
- **R8:** No schema change is introduced; `password_enc`, `password_nonce`, `ssh_enc`, `ssh_nonce` already exist through `Storage::new`.
- **R9:** A failure on one row does not abort the remaining rows; failures are counted and left untouched for the next unlock.
- **R10:** No IPC command, frontend change or public type change is introduced.

## Acceptance Criteria

- **AC1** (R1, R3): With two `connections` rows holding plaintext passwords, after `set_master_key` both rows have `password IS NULL`, non-null `password_enc` and a 12-byte `password_nonce`.
- **AC2** (R1, R5): With no master key set, `migrate_plaintext_credentials` returns zero and every row is byte-identical.
- **AC3** (R7): Running the migration twice returns zero changes on the second call and row contents are unchanged.
- **AC4** (R2, R3): A `connections.ssh` JSON with password, private key and passphrase is replaced by `ssh_enc`/`ssh_nonce` and the JSON no longer contains those values.
- **AC5** (R2): A `connection_database_credentials` row with plaintext password is migrated to `password_enc`/`password_nonce`.
- **AC6** (R4, R9): A row that fails encryption (injected error) keeps its plaintext value, is counted as failed, and does not prevent other rows from migrating.
- **AC7** (R6): Code review confirms the only log emitted by the migration contains aggregate counts; no secret, ciphertext or nonce is logged.
- **AC8** (R4): After migration, `ConnectionService::get_connection` decrypts the stored secret and the connection still authenticates with the existing driver test.
- **AC9** (R10): `git diff` contains no changes under `src-tauri/src/presentation/` or `frontend/src/`.

## Contracts / Interfaces

Rust, infrastructure layer:

```rust
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct CredentialMigrationReport {
    pub connections: u32,
    pub database_credentials: u32,
    pub ssh: u32,
    pub failed: u32,
}

impl Storage {
    pub async fn migrate_plaintext_credentials(&self) -> AppResult<CredentialMigrationReport>;
}
```

Trigger in `AppState::set_master_key` (application layer), after `storage.set_master_key(key)`:

```rust
if let Err(error) = self.storage.migrate_plaintext_credentials().await {
    tracing::warn!("credential migration failed: {error}");
}
```

`Storage` emits the single aggregate `tracing::info!` (counts only) when at least one row was migrated or failed.

No Tauri command and no frontend contract.

## Edge Cases

- **E1:** `password` is empty string → ignored.
- **E2:** `password` equals the redaction marker `********` → ignored (UI sentinel, not a secret).
- **E3:** Existing `password_enc` is present → row skipped, plaintext is not touched.
- **E4:** `ssh` is `NULL`, empty, or not valid JSON → row counted as failed, left unchanged.
- **E5:** `ssh` has no secret fields → no `ssh_enc` write, JSON normalized only if needed.
- **E6:** Stored nonce is not 12 bytes → row counted as failed.
- **E7:** Two unlock calls run concurrently → the storage master-key read and per-row transactions make the second run a no-op.
- **E8:** Database opened read-only or locked → error returned, unlock continues, next unlock retries.
- **E9:** Master key changes between sessions → ciphertext is always produced with the key active at migration time.

## Non-Functional Requirements

- Linear cost in the number of rows with plaintext secrets; rows are selected with indexed/primary-key access.
- No network access and no additional dependency.
- Adds no more than one `SELECT` per table plus one `UPDATE` per row on unlock.
- Compatible with Linux, macOS and Windows; no OS-specific code.
- No plaintext secret is written to disk, logs, crash reports or test snapshots.

## Out of Scope

- Master-key rotation or re-encryption of already encrypted rows.
- Assistant provider API keys (`assistant_providers.api_key_enc`), which already encrypt through `get_master_key` at write time.
- SSH private-key files on disk.
- Frontend changes or user-facing migration UI.

## Traceability

| Requirement | Tasks | Tests |
|-------------|-------|-------|
| R1          | T1, T2 | `storage::tests::migration_encrypts_plaintext_and_is_idempotent`, trigger reviewed in `AppState::set_master_key` |
| R2          | T3, T4 | `storage::tests::migration_encrypts_ssh_and_database_credentials` |
| R3          | T3     | `storage::tests::migration_encrypts_plaintext_and_is_idempotent` (AES-GCM round-trip) |
| R4          | T1     | `storage::tests::migration_encrypts_plaintext_and_is_idempotent` |
| R5          | T2     | `storage::tests::migration_requires_master_key` |
| R6          | T5     | review: the migration logs aggregate counts only |
| R7          | T1     | `storage::tests::migration_encrypts_plaintext_and_is_idempotent` |
| R8          | T1     | `storage::tests::migration_requires_master_key` (enc columns present) |
| R9          | T1     | `storage::tests::migration_continues_after_malformed_row` |
| R10         | T1, T2 | review: no `presentation/` or `frontend/` diff |
| AC8 (auth)  | T6     | cipher round-trip covered; live-engine authentication remains a manual check |
