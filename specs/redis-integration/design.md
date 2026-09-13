# Design: Redis Integration

- **Spec:** `specs/redis-integration/spec.md`
- **Status:** Draft

## Context

Toketeo's `DbDriver` contract was designed for SQL and document engines. Redis is a key-value store with native data structures, no schema, and no SQL. The design fits Redis into the contract by **native mapping** (no normalization), keeping engine-specific behavior visible to the UI.

## Architecture & Layers

```
Presentation (Tauri commands)  →  redis PING test, identifier quoting, free-command entry
        │
Application (orchestration)    →  explorer_service (SELECT <db> context), connection_service (no BEGIN)
        │
Infrastructure (drivers)       →  RedisDriver (fred) + DriverFactory arm + connection string builder
        │
Domain / models                →  DbType::Redis, DriverCapabilities, UpsertStrategy::Hset
```

Frontend mirrors the split: `types/database.ts` (enum + capabilities), `components/connections/*` (wizard/sidebar), `components/explorer/tabs/DataTab.tsx` (browser), `components/query/*` + `lib/redisLanguage.ts` (editor), `services/schema.service.ts` (IPC).

## Contracts

- `DbType::Redis` and `DatabaseType.REDIS` are the single source of truth for engine identity.
- `RedisDriver` implements `DbDriver`, `DataReader`, `DataWriter`, `CapabilityProvider`.
- `execute()` normalizes replies via `redis_value_to_json()` and the column mapping table from the spec.
- Connection string: `redis://[:password@]host[:port][/db]`.

## Data Flow

1. Connection wizard collects host/port/password/database → `connection_string_builder` → `RedisDriver::new(url, pool_config)`.
2. Explorer calls `fetch_databases()` → `SELECT <db>` selects the namespace context.
3. `fetch_tables()` runs cursor `SCAN MATCH` and groups keys by namespace.
4. Selecting a key triggers type-aware `fetch_columns()`/`fetch_rows()`.
5. Free commands go through `execute()` and are rendered as a typed `QueryResult`.

## Decisions

| Decision | Choice | Rationale | Alternative rejected |
|----------|--------|-----------|----------------------|
| Redis client | `fred` (async, tokio) | Pooling, serde, tokio compatibility | `redis-rs` (less ergonomic pooling) |
| Table model | Namespace before `:` | Practical grouping without inventing schemas | Raw `SCAN *` listing only |
| Relational metadata | Empty collections | Preserve engine fidelity; no fake structure | Synthesize tables/columns from keys |
| Pagination | Cursor `SCAN` | Non-blocking on large keyspaces | `KEYS *` in browser paths |
| Upsert | `UpsertStrategy::Hset` | Native hash semantics | Generic merge |
| Transactions | Skip `BEGIN` | Redis MULTI/EXEC differs from SQL | Emulate SQL transactions |
| Product scope | Cross-DB Sync excluded | Keep this spec focused; avoid coupling | Redis in sync (source and/or target) |
| JSON module | No RedisJSON | Avoid optional-module complexity | Detect and use RedisJSON |
| Free commands | Any command + destructive gate | Admin tool needs the full command set | Read-only allowlist |
| Key model | Namespace before `:` + `SCAN` patterns | Practical grouping and filtering | Flat `SCAN` listing only |

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| `KEYS *` blocks the server | High | Use cursor `SCAN` with `COUNT` |
| Password leakage in logs/errors | High | Redact Redis URL credentials; R14 guard |
| Redis outage blocks other engines | High | Independent pool/lifecycle; timeouts; R15/AC10 |
| Destructive commands (FLUSH*) | High | Confirmation gate |
| Type-specific reads misuse (`HGETALL` on a list) | Medium | Branch on `TYPE` before reading |

## Rollout / Migration

- Purely additive: new enum variant, new driver, new UI mode; existing engines are untouched.
- No data migration. Feature is gated by selecting the Redis engine.
- Cross-DB Sync is out of scope (Redis is neither source nor target).
