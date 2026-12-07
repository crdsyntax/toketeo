# Feature: Redis Integration

- **Spec ID:** SPEC-001
- **Slug:** `redis-integration`
- **Status:** Approved
- **Owner:** @crdsyntax
- **Related issue:** <to be linked>

## Summary

Add **Redis** as the sixth database engine in Toketeo. Redis is a key-value store with native data structures (string, list, set, sorted set, hash), no schema, and no SQL. This spec defines how Redis is exposed through the existing `DbDriver` contract without distorting it: Redis metadata is surfaced natively, the UI adapts to the engine (never normalizes it), and the driver stays isolated from SQL connection pools.

## Requirements

- **R1:** The backend exposes `DbType::Redis` (with `Display == "redis"`) and the frontend exposes `DatabaseType.REDIS === "redis"`.
- **R2:** A Redis connection is built from `redis://[:password@]host[:port][/db]`; the `database` field maps to the Redis database number (0–15); default port is `6379`.
- **R3:** `RedisDriver` implements the `DbDriver` contract: `fetch_databases()` via `INFO KEYSPACE` (db0…dbN); `fetch_tables()` via `SCAN` mapping the namespace (text before `:`) to a "table"; `fetch_columns()` type-aware (`TYPE` then `HGETALL`/`LRANGE`/`SMEMBERS`/`ZRANGE` as applicable); `fetch_ddl()` from `DUMP`/`TTL`/`TYPE`; `execute()` runs a free Redis command; `close()` quits the client.
- **R4:** `fetch_schemas()`, `fetch_views()`, `fetch_procedures()`, `fetch_triggers()`, `fetch_functions()`, `fetch_indexes()`, `fetch_foreign_keys()`, `fetch_constraints()`, and `fetch_parameters()` return empty results for Redis.
- **R5:** The driver implements `DataReader` (`fetch_rows()` via cursor `SCAN` + type-specific reads; `count_rows()` via `DBSIZE`/`SCAN`) and `DataWriter` (`upsert_rows()` via `SET`/`HSET`/`LPUSH`/`SADD`).
- **R6:** `CapabilityProvider` reports `supports_transactions=false`, `supports_savepoints=false`, `supports_upsert=true`, `upsert_strategy=Hset`, `supports_keyset_pagination=false`, `supports_streaming=true`, `max_batch_size=1000`, and does not advertise relational or returning support.
- **R7:** `execute()` normalizes any Redis reply into a typed `QueryResult` using a fixed column mapping (see Contracts) instead of returning raw values.
- **R8:** Transactions are skipped for Redis: no `BEGIN` is issued, and the connection test succeeds by running `PING` and verifying `PONG`.
- **R9:** The explorer uses the Redis database number as context (`SELECT <db>`) and hides tabs that do not apply to Redis (DDL, Foreign Keys, Constraints, Indexes).
- **R10:** The frontend declares Redis engine capabilities (all relational features `false`, `supportsFilter=true`, `hasTransactions=false`, `defaultPort=6379`) and shows Redis in the connection wizard (amber color, port 6379, host/port/password/database fields, no schema field) and sidebar.
- **R11:** The data browser renders a Redis mode: SCAN pattern input, dynamic columns per key type (String→`value`; Hash→`field`,`value`; List→`index`,`value`; Set→`member`; Sorted Set→`member`,`score`), an "Execute Command" action, and hidden inapplicable tabs.
- **R12:** The query editor detects Redis mode and uses a dedicated CodeMirror `redisLanguage` (`frontend/src/lib/editor/redisLanguage.ts`) for syntax highlighting and command autocomplete, with the editor labelled "Redis Command".
- **R13:** Withdrawn. The explorer and query editor operate Redis keys through the generic `SCAN`/command execution path; no dedicated `getRedis*` schema-service functions are required.
- **R14:** Any non-destructive Redis command may be executed freely; destructive commands (`FLUSHDB`, `FLUSHALL`) are rejected by the driver with a validation error instead of being executed; Redis passwords are never logged.
- **R15:** The Redis driver uses its own connection lifecycle, never shares or blocks SQL pools, and handles connection timeouts gracefully.

## Acceptance Criteria

- **AC1** (R1): `DbType::Redis.to_string() == "redis"` and `DatabaseType.REDIS === "redis"`.
- **AC2** (R2): For a config with host `h`, port `p`, db `d`, the builder yields `redis://h:p/d`; omitting port yields `6379`.
- **AC3** (R3, R4): With a mocked Redis returning `INFO KEYSPACE` containing `db0`/`db1`, `fetch_databases()` returns those names; every relational metadata method returns an empty collection.
- **AC4** (R3): `fetch_tables()` maps keys `user:1`, `user:2`, `session:a` to namespaces `user` and `session`.
- **AC5** (R7): `execute()` produces the documented columns and row counts: `GET k`→`["value"]`; `MGET`→`["key","value"]`; `HGETALL`→`["field","value"]`; `LRANGE`→`["index","value"]`; `SMEMBERS`→`["member"]`; `ZRANGE … WITHSCORES`→`["member","score"]`; `DBSIZE`→`["dbsize"]`; errors→`["(error)"]`.
- **AC6** (R6): The capability flags exactly match R6.
- **AC7** (R8): The connection test returns success on `PONG` and no `BEGIN`/transaction command is sent for Redis.
- **AC8** (R9): For a Redis connection, the DDL, Foreign Keys, Constraints, and Indexes tabs are not rendered.
- **AC9** (R14): `FLUSHDB`/`FLUSHALL` are rejected with a validation error and never executed; log output contains no Redis password.
- **AC10** (R15): Simulating a Redis connection failure/timeout does not affect concurrent SQL connection operations.

## Contracts / Interfaces

- **Rust enum:** `DbType::Redis` in `src-tauri/src/db/mod.rs` (single source of truth).
- **Rust types:** `RedisDriver` in `src-tauri/src/db/redis.rs` implementing `DbDriver`, `DataReader`, `DataWriter`, `CapabilityProvider`; `UpsertStrategy::Hset` in `src-tauri/src/models/sync.rs`.
- **Connection URL:** `redis://[:password@]host[:port][/db]` via `connection_string_builder.rs`.
- **Frontend enum:** `DatabaseType.REDIS` in `frontend/src/types/database.ts`.
- **Frontend language:** `REDIS_LANGUAGE_ID` and `redisLanguage` in `frontend/src/lib/editor/redisLanguage.ts`.
- **`execute()` column mapping:**

  | Command | Columns | Rows |
  |---|---|---|
  | `GET key` | `value` | 1 |
  | `MGET k1 k2 …` | `key`, `value` | N |
  | `HGETALL key` | `field`, `value` | N |
  | `LRANGE key 0 -1` | `index`, `value` | N |
  | `SMEMBERS key` | `member` | N |
  | `ZRANGE key 0 -1 WITHSCORES` | `member`, `score` | N |
  | `INFO` | `key`, `value` | N |
  | `SCAN 0` | `cursor`, `key` | N |
  | `KEYS *` | `key` | N |
  | `DBSIZE` | `dbsize` | 1 |
  | error | `(error)` | 1 |

## Edge Cases

- **E1:** Keys without a namespace separator (e.g. `session`) map to a table named after the key; keys with multiple `:` use the first segment as namespace.
- **E2:** Non-hash types must not be read with `HGETALL`; `fetch_columns`/`fetch_rows` branch on `TYPE`.
- **E3:** Redis unreachable/timeout during connect or query returns a typed error and does not panic.
- **E4:** `FLUSHDB`/`FLUSHALL` and other destructive commands are blocked without confirmation.
- **E5:** Empty database (`DBSIZE == 0`) returns empty result sets, not errors.

## Non-Functional Requirements

- Redis connection lifecycle is independent from SQL pools and must not block other engines.
- Connection timeouts are handled; no password appears in logs or error payloads.
- Large key spaces are paged with cursor `SCAN` (no `KEYS *` in execution paths of the browser).

## Out of Scope

- Redis Cluster and Sentinel topologies (initial target: standalone).
- RedisJSON module support.
- Cross-DB Sync: Redis is neither a source nor a target in this spec.
- Streams, Bitmaps, HyperLogLog, and Pub/Sub inspection.
- Dedicated `getRedisDatabases`/`getRedisKeys`/`getRedisKeyInfo` service functions (R13 withdrawn).

## Decisions

- **D1 (Q1):** Cross-DB Sync is out of scope — Redis is neither a source nor a target here.
- **D2 (Q2):** RedisJSON is not supported for now; revisit if the module is present.
- **D3 (Q3):** Any Redis command may be executed freely; destructive commands (`FLUSHDB`, `FLUSHALL`, and similar) require explicit confirmation.
- **D4 (Q4):** Keys are modeled as tables by namespace (segment before `:`); `SCAN` patterns filter and expand.

## Traceability

| Requirement | Tasks | Tests |
|-------------|-------|-------|
| R1  | T1, T10 | `db::redis::tests::redis_db_type_display` |
| R2  | T6      | `connection_string_builder::tests::test_build_redis_url`, `db::redis::tests::extracts_database_from_url` |
| R3  | T2, T4  | `db::redis::tests::namespaces_use_segment_before_colon`; integration pending (T17) |
| R4  | T2      | integration pending (T17) |
| R5  | T4      | integration pending (T17) |
| R6  | T3      | `db::redis::tests::capabilities_match_spec` |
| R7  | T4      | integration pending (T17) |
| R8  | T7, T8  | integration pending (T17) |
| R9  | T8      | review (explorer tab visibility) |
| R10 | T10, T11, T12 | review (wizard, sidebar, capabilities) |
| R11 | T14     | review (RedisDataTab) |
| R12 | T13, T14 | `frontend/src/lib/editor/redisLanguage.test.ts` |
| R13 | —       | withdrawn |
| R14 | T4      | integration pending (T17) |
| R15 | T4      | integration pending (T17) |
