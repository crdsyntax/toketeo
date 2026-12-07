# Design: 2Shell handoff via deep link

- **Spec:** `specs/handoff-deep-link/spec.md`
- **Status:** Approved

## Context

2Shell is the companion application that already holds the connection profile. Toketeo is the consumer. Passing credentials through the URL would leak them into shell history, process listings and OS logs, so the deep link carries only a 32-byte capability token and the payload is fetched from a local socket.

The implementation already exists in `src-tauri/src/application/handoff.rs`; this design documents the contract it must preserve and the boundaries it must not cross.

## Architecture & Layers

- **Presentation** (`lib.rs`): registers the `toketeo` scheme, the single-instance plugin, and forwards deep-link URLs to the application layer. Commands expose `handoff_status` only.
- **Application** (`application/handoff.rs`): URL parsing, socket handshake, envelope validation, orchestration of import + connect, event emission.
- **Application** (`connection_service.rs`): `import_payload` merges existing secrets, encrypts and persists.
- **Infrastructure** (`storage.rs`): SQLite upsert; encryption through `infrastructure/crypto.rs`.
- **Frontend** (`useToketeoHandoff`, `HandoffToast`): event listeners, query invalidation, banner and navigation.

The module never touches a driver directly; connection attempts go through `ConnectionService::connect`.

## Contracts

Identical to `spec.md` (`Contracts / Interfaces`): deep-link grammar, three-step JSON-line handshake, envelope schema, `handoff_status` view and the three event payloads.

## Data Flow

1. The OS delivers `toketeo://connect?v=1&token=…` to the running instance, or a second instance forwards it through the single-instance plugin.
2. `lib.rs` calls `handoff::handle_url`, which parses the URL and focuses the main window.
3. `handle_url` connects to the platform socket within 5 s and sends `{"v":1,"token":…}`.
4. The 2Shell server validates the token and replies with the envelope or an error code.
5. `import_envelope` validates/normalizes, checks `require_unlock`, and calls `ConnectionService::import_payload` (encrypt + upsert by id).
6. The client acknowledges the result over the same socket.
7. Toketeo emits `handoff:received`; if `autoConnect`, it calls `ConnectionService::connect` and emits `handoff:connected` or `handoff:error`.
8. The frontend invalidates the `connections` query, shows the banner and navigates to Connections.

## Decisions

| Decision | Choice | Rationale | Alternative rejected |
|----------|--------|-----------|----------------------|
| Credential transport | Token in URL, payload over local socket | URL stays short and non-sensitive; token is single-use | Full payload in URL (leaks to logs/history) |
| Token format | 32 random bytes, base64url, 43 chars | Fixed length, easy validation, 256-bit entropy | JWT (needs signing keys and clock handling) |
| Socket location | XDG runtime dir, tmp fallback, Windows pipe | Follows OS conventions and per-user isolation | Fixed `/tmp` path (collision/security) |
| Persistence key | UUID provided by 2Shell | Idempotent re-import and update | Name-based upsert (renames duplicate) |
| Secret handling | Reuse `ConnectionService::import_payload` | Single encryption path, existing tests | Direct `Storage::save_connection` (bypasses encryption) |
| Session gate | `require_unlock` before any write | Prevents storing secrets without a key | Import and encrypt later |
| Connect failure | Keep the saved connection, emit error | The user can retry from the UI | Delete the row (data loss) |

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| A local process races the token and reads the payload | Credential disclosure | Token is 256-bit, single-use on the server, socket is per-user; 2Shell must bind the socket 0600 |
| Token leaks through logs or crash reports | Credential disclosure | Never log the URL/token; only error codes; events exclude the token |
| Replay of the deep link | Duplicate import | Server rejects consumed tokens (`ALREADY_DELIVERED`); upsert by id |
| Malformed envelope writes partial data | Data corruption | Validate fully before `import_payload`; single upsert |
| Session locks mid-flow | Import fails | `LOCKED` before any write; no partial row |
| Deep-link registration unsupported on Linux | Feature unavailable from browser | Registration attempted at startup; warning only; manual URL still works when the app is running |

## Rollout / Migration

- The scheme is registered in `tauri.conf.json` (`plugins.deep-link.desktop.schemes`) and at runtime on Linux and debug Windows.
- No database schema change; existing `password_enc`/`ssh_enc` columns are reused.
- Backward compatible: without a deep link the app behaves as before.
- Rollback: remove the plugin registration and the `handoff:*` listeners; stored connections remain valid.
