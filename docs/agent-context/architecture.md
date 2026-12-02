# Architecture Summary

Toketeo is a **desktop multi-engine database orchestration runtime**: Rust backend (Tauri commands) + React frontend (metadata UI).

## Layers

```
┌─────────────────────────────────────────────────────────┐
│  frontend/   React + Zustand + services (IPC clients)   │
└───────────────────────────┬─────────────────────────────┘
                            │  tauri invoke / events
┌───────────────────────────▼─────────────────────────────┐
│  presentation/   Tauri commands (validate + delegate)   │
├─────────────────────────────────────────────────────────┤
│  application/    Use-case orchestration                 │
│    compare/  sync/  explorer  connection  audit  …      │
├─────────────────────────────────────────────────────────┤
│  infrastructure/  scheduler, crypto, driver factory     │
│  db/              DbDriver impls per engine             │
│  ssh/             tunnels                               │
├─────────────────────────────────────────────────────────┤
│  models/   Shared IPC DTOs only (no business domain)    │
│  state.rs  AppState, sessions, SyncController           │
│  storage.rs  Local SQLite persistence                   │
└─────────────────────────────────────────────────────────┘
```

| Layer | Path | Allowed |
|-------|------|---------|
| UI | `frontend/src` | Render DTOs, UI state, invoke services |
| Presentation | `presentation/tauri` | Typed commands, no SQL |
| Application | `application/*` | Orchestrate drivers/services |
| Infrastructure | `db/*`, `infrastructure/*`, `ssh/*` | Engine I/O, pools, jobs, crypto |
| Domain (minimal) | `models/*` | QueryResult, Compare reports, etc. |

## Expected Flow

1. UI calls `tauriApi.invoke('command_name', args)`.
2. Command validates input, resolves `Arc<dyn DbDriver>` from `AppState`.
3. Application service orchestrates metadata/query/compare/sync.
4. Driver executes engine-specific operations.
5. Structured DTO returns to UI; long jobs emit progress events and honor `SyncController` (pause/cancel).

## DB Compare (example vertical)

```
ComparePage → compareStore → compare.service
    → compare_schemas | compare_data | generate_sync_script
        → CompareService
            → schema/* | data/* | script_generator/*
                → DbDriver (source + target)
```

## Cloud app-database mirror (dbhub)

The application database stays local (`<app_data_dir>/toketeo.db`, `sqlx` SQLite with WAL). The cloud layer is an optional, versioned mirror:

- Bootstrap order in `lib.rs`: `app_data_dir` → `CloudSync::bootstrap` (load/validate `cloud.json`, import `cloud.token`, optional startup pull with a 15 s bound) → `Storage::new` → `AppState`/commands. A failed bootstrap is recorded in `cloud_status` and never blocks startup.
- Configuration lives in `<app_data_dir>/cloud.json` (0600), the AES-256-GCM token key in `cloud.key` (0600). The bearer token is never returned over IPC or logged; only `has_token` is exposed.
- Push: `VACUUM INTO` a temporary snapshot, `PUT /v1/databases/<name>` with `X-Db-Base-Version`; `409` maps to `CloudError::Conflict`. Automatic pushes are coalesced with a 5 s debounce.
- Pull: download to a temporary file, verify the SQLite header, `quick_check` and sha256, require no active pool connections, keep `toketeo.db.pre-pull-<epoch>`, then replace the file. Manual pulls restart the app so the pool is recreated against the restored database.
- TLS uses only the pinned `dbhub-ca.pem` (`add_root_certificate` + `tls_built_in_root_certs(false)`); certificate validation is never disabled.

## Guidance for Agents

- Follow existing layering; no cross-cutting shortcuts (SQL in commands, domain logic in React).
- Do not normalize metadata across engines.
- Prefer incremental changes; match surrounding module style.
- Keep IPC types in sync: `models/*.rs` ↔ `frontend/src/types/*.ts`.
- Full module maps: `docs/backend-modules.md`, `docs/frontend-modules.md`.
)
