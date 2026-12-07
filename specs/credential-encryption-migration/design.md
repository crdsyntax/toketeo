# Design: Credential encryption migration

- **Spec:** `specs/credential-encryption-migration/spec.md`
- **Status:** Approved

## Context

`Storage::new` creates the `*_enc` / `*_nonce` columns and the write path encrypts secrets when `AppState::get_decryption_key()` succeeds. Two situations leave plaintext at rest:

1. Rows written before the encryption columns existed.
2. Rows written while the session was locked (`save_connection` skips encryption when the key is unavailable).

The read path already tolerates both formats (`ConnectionService::decrypt_connection` prefers `password_enc` and leaves `password` untouched), so a one-time migration is backward compatible.

## Architecture & Layers

- **Infrastructure** (`storage.rs`): owns the SQL, the transaction boundaries and the report. It already holds `master_key: RwLock<Option<[u8; 32]>>` and the SQLite pool.
- **Application** (`state.rs`): triggers the migration from the unlock path; no business rules beyond invocation and aggregate logging.
- **Presentation**: unchanged. No new command.
- **Frontend**: unchanged.

`storage.rs` already depends on `crate::infrastructure::crypto`, so no new module dependency is required.

## Contracts

Matches `spec.md`: `CredentialMigrationReport` and `Storage::migrate_plaintext_credentials()`.

Internal selection queries:

```sql
SELECT id, password FROM connections
 WHERE password IS NOT NULL AND password <> '' AND password_enc IS NULL;

SELECT id, ssh FROM connections
 WHERE ssh IS NOT NULL AND ssh <> '' AND ssh_enc IS NULL;

SELECT connection_id, database, password FROM connection_database_credentials
 WHERE password IS NOT NULL AND password <> '' AND password_enc IS NULL;
```

Update statements:

```sql
UPDATE connections
   SET password = NULL, password_enc = ?, password_nonce = ?
 WHERE id = ? AND password = ?;

UPDATE connections
   SET ssh = ?, ssh_enc = ?, ssh_nonce = ?
 WHERE id = ? AND ssh = ?;

UPDATE connection_database_credentials
   SET password = NULL, password_enc = ?, password_nonce = ?
 WHERE connection_id = ? AND database = ? AND password = ?;
```

The conditional `AND <plaintext column> = ?` makes each update idempotent and safe against a concurrent save between the read and the write.

## Data Flow

1. User unlocks the app (`unlock_session`, `unlock_with_totp`, Windows Hello, or recovery).
2. `AppState::set_master_key` stores the key in `state.master_key` and calls `storage.set_master_key(key)`.
3. `set_master_key` awaits `storage.migrate_plaintext_credentials()`.
4. Storage reads the pooled key; if absent, returns `Ok(zero report)`.
5. For each candidate row: encrypt → update inside a transaction → count.
6. Failures increment `failed`, log only the table name and count, and continue.
7. `Storage` emits a single `tracing::info!` with aggregate counts; `set_master_key` returns after the migration completes.

## Decisions

| Decision | Choice | Rationale | Alternative rejected |
|----------|--------|-----------|----------------------|
| Trigger point | `AppState::set_master_key` | It is the single place where the key becomes available for every unlock method | Background task at startup (no key), lazy migration on read (spreads writes) |
| Transaction granularity | Per row | One malformed row must not block the rest (R9) | One transaction for all rows |
| Cipher format | Reuse `crypto::encrypt` and existing column formats | Read path already expects it; no versioning needed | New envelope format (requires read-path changes) |
| SSH handling | Parse `ssh` JSON, encrypt secret fields as `Vec<(String, String)>`, rewrite JSON without secrets | Matches `ConnectionService::encrypt_connection` / `decrypt_connection` | Encrypt the whole JSON blob (breaks host/port/user editing) |
| Concurrency guard | Conditional `UPDATE ... WHERE plaintext = ?` | Detects a concurrent save/delete and avoids overwriting newer data | Global write lock on the table |

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| Plaintext nulled before the encrypted write commits | Secret loss | Encrypt and update in the same transaction; only then set `password = NULL` |
| A malformed `ssh` JSON blocks migration | Stale plaintext | Count as failed, leave row untouched, retry next unlock |
| Unlock latency grows with many rows | UX | Single pass, one update per affected row; expected volume is small |
| Migration runs while a save is in flight | Lost update | Conditional update keyed by the previous plaintext value |
| Tests assert on real log content | Flaky/leaky | Use a capturing subscriber and assert on absence of fixtures |

## Rollout / Migration

- No schema change and no data backfill outside the described columns.
- The change is transparent to the UI and to existing connections.
- Recommended order: ship in 0.5.86, verify on a copy of an affected database (`PRAGMA table_info(connections)` and counts), then release.
- Rollback: revert the commit. Already migrated rows keep working with the current read path; reverting does not restore plaintext.
