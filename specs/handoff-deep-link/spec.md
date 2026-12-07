# Feature: 2Shell handoff via deep link

- **Spec ID:** SPEC-044
- **Slug:** `handoff-deep-link`
- **Status:** Approved
- **Owner:** @crdsyntax
- **Related issue:** —

## Summary

Toketeo must accept a database connection delivered by 2Shell through the custom URL scheme `toketeo://connect`. The deep link carries only a short-lived capability token; the connection payload is fetched over a local socket from the 2Shell process that is waiting for it. The flow persists the connection encrypted, optionally connects it, and reports progress to the UI through Tauri events.

## Requirements

- **R1:** The only accepted deep link is `toketeo://connect?v=1&token=<43-char-base64url>`; scheme, host, version, parameter set, userinfo, port, path and fragment are validated strictly.
- **R2:** The token is base64url without padding, exactly 43 characters decoding to 32 bytes. It is a capability credential: it is never logged, persisted or returned over IPC.
- **R3:** The socket path is platform-specific: `$XDG_RUNTIME_DIR/2shell/handoff.sock` on Linux when the path is at most 100 characters, otherwise `$TMPDIR/2shell-handoff-<uid>.sock`, otherwise `/tmp/2shell-handoff-<uid>.sock`; `\\.\pipe\2shell-handoff` on Windows.
- **R4:** The handshake is three steps over one connection: client sends one JSON line `{"v":1,"token":"…"}` within 5 s; server replies one JSON line of at most 1 MiB; client replies one result line within 15 s.
- **R5:** The server response is `{"ok":true,"payload":<envelope>}` or `{"ok":false,"code":"…","message":"…"}`; unknown fields are rejected in the envelope.
- **R6:** The envelope is validated and normalized before persistence: protocol 1; `type` is `mysql` or `mariadb`; ports 1–65535; name 1–120 chars; host 1–255; user 1–128; environment normalized to `production|staging|development|local`; SSH `authType` is `key` or `password`; `keyPath` takes precedence over inline `privateKey`.
- **R7:** Import requires an unlocked session. When locked, the import fails with `LOCKED` and writes nothing.
- **R8:** Persistence goes through `ConnectionService::import_payload`: secrets are encrypted with the session key, plaintext is never stored, and the connection is upserted by the UUID carried in the envelope.
- **R9:** Re-importing the same id updates the existing connection without duplicating it and preserves previously stored secrets when the new payload omits them.
- **R10:** `options.autoConnect` defaults to `true`; when false the connection is only saved. A failed connection attempt keeps the saved connection and reports `CONNECT_FAILED`.
- **R11:** UI notifications use the Tauri events `handoff:received`, `handoff:connected` and `handoff:error` with camelCase payloads; `handoff_status` returns the last status (`idle|received|connected|error`, code, message, connection id/name, timestamp).
- **R12:** Only one handoff is processed at a time (`HANDOFF_BUSY`). A second application instance focuses the main window and forwards the URL through the single-instance plugin.
- **R13:** Every failure maps to a stable code: `VERSION_UNSUPPORTED`, `URL_INVALID`, `HANDOFF_BUSY`, `TOKEN_INVALID`, `TOKEN_EXPIRED`, `ALREADY_DELIVERED`, `PAYLOAD_TOO_LARGE`, `PEER_REJECTED`, `UNDELIVERABLE`, `CANCELLED`, `LOCKED`, `IMPORT_FAILED`, `CONNECT_FAILED`.
- **R14:** The UI shows a dismissible banner for received/connected/error states and localizes the error codes; it never blocks the rest of the app.
- **R15:** The flow performs no network request; communication is limited to the local socket/named pipe.

## Acceptance Criteria

- **AC1** (R1, R2): A valid link parses to version 1 and its token; wrong scheme, host, version, duplicated/extra parameter, fragment, path, port or a token with invalid length/charset is rejected with `URL_INVALID` or `VERSION_UNSUPPORTED`.
- **AC2** (R3): On Linux, a short `XDG_RUNTIME_DIR` selects `…/2shell/handoff.sock`; a missing or too-long value falls back to the tmp/uid path (unit test with fixture paths).
- **AC3** (R4, R5): A mocked Unix listener completes the three-step handshake and returns the envelope; a response larger than 1 MiB fails with `PAYLOAD_TOO_LARGE`.
- **AC4** (R7): Importing while locked returns `LOCKED` and the connections table stays empty.
- **AC5** (R8): Importing while unlocked stores `password_enc` and `ssh_enc` non-null and `password` null.
- **AC6** (R9): A second import with the same id and a changed name leaves one row with the new name and keeps the encrypted secrets.
- **AC7** (R10): `autoConnect=false` never invokes connect; `autoConnect=true` invokes it and emits `handoff:connected`; a connect error emits `handoff:error` with `CONNECT_FAILED` and the row remains.
- **AC8** (R11, R14): The frontend receives the three events with camelCase fields, invalidates the connections query, and shows the localized banner.
- **AC9** (R12): A second instance with a `toketeo://` URL focuses the main window and the first instance processes the URL.
- **AC10** (R13): Each code is produced by its documented condition and `handoff_status` exposes the last one.
- **AC11** (R6): Out-of-range port, empty name, oversized user/host, unsupported db type, unsupported SSH auth type and unknown envelope fields are rejected with `IMPORT_FAILED` or `URL_INVALID`.
- **AC12** (R15): No `reqwest`/HTTP client is used by the handoff module (review + `grep`).

## Contracts / Interfaces

Deep link:

```
toketeo://connect?v=1&token=<base64url-no-pad, 32 bytes>
```

Socket frames (one line each, UTF-8 JSON):

| Direction | Frame |
|---|---|
| Client → server | `{"v":1,"token":"<token>"}` |
| Server → client (ok) | `{"ok":true,"payload":<HandoffEnvelope>}` |
| Server → client (error) | `{"ok":false,"code":"TOKEN_INVALID","message":"…"}` |
| Client → server | `{"ok":true,"connectionId":"…","connecting":true}` |
| Client → server (error) | `{"ok":false,"code":"IMPORT_FAILED","message":"…"}` |

Envelope (unknown fields rejected):

```json
{
  "protocol": 1,
  "connection": {
    "id": "<uuid>",
    "name": "…",
    "environment": "production|staging|development|local",
    "type": "mysql|mariadb",
    "host": "…",
    "port": 3306,
    "user": "…",
    "password": "…",
    "database": "…",
    "defaultDatabase": "…",
    "authEnabled": true,
    "readOnly": false,
    "ssh": {
      "host": "…",
      "port": 22,
      "user": "…",
      "authType": "key|password",
      "password": "…",
      "keyPath": "…",
      "privateKey": "…",
      "passphrase": "…"
    }
  },
  "options": { "autoConnect": true, "readOnly": false },
  "origin": { "app": "2Shell", "version": "…", "profileId": "…", "profileName": "…", "sentAt": 0 }
}
```

Tauri:

- Command `handoff_status` → `HandoffStatusView { state, lastCode, lastMessage, lastConnectionId, lastConnectionName, updatedAt }`.
- Events `handoff:received { connectionId, connectionName, autoConnect }`, `handoff:connected { connectionId, connectionName }`, `handoff:error { code, message, connectionId?, connectionName? }`.

## Edge Cases

- **E1:** Server closes the socket before replying → `UNDELIVERABLE` within 5 s.
- **E2:** Token reused after delivery → `ALREADY_DELIVERED` (server-side) and surfaced unchanged.
- **E3:** `keyPath` and `privateKey` both present → `keyPath` wins, inline key is dropped.
- **E4:** `options.readOnly=true` → saved connection is read-only even if `connection.readOnly=false`.
- **E5:** Malformed envelope JSON → `IMPORT_FAILED`, no row written.
- **E6:** Session locks during the handshake → `LOCKED` before any write.
- **E7:** App started by the deep link → URL is handled at startup via `get_current()` and then via `on_open_url`.
- **E8:** Deep-link registration fails → warning only; the app keeps running.

## Non-Functional Requirements

- No additional runtime dependency and no network access.
- Handshake is bounded by 5 s I/O and 15 s result timeouts; frame size is capped at 1 MiB.
- Secrets are `SecretString`/`zeroize`d and redacted in `Debug`.
- Compatible with Linux (Unix socket), Windows (named pipe) and macOS (Unix socket); release Windows relies on installer registration of the scheme.
- All imports and errors are traceable through `handoff_status` without exposing credentials.

## Out of Scope

- Sending a handoff from Toketeo to another app.
- Protocol v2 or additional envelope fields.
- Peer credential checks beyond the capability token and OS-local socket.
- Bulk or multi-connection handoff.

## Traceability

| Requirement | Tasks | Tests |
|-------------|-------|-------|
| R1, R2 | T1 | `application::handoff::tests::parse_deep_link_*` |
| R3 | T2 | `application::handoff::tests::socket_path_*` |
| R4, R5 | T3 | `application::handoff::tests::execute_socket_handoff_completes_three_step_handshake` |
| R6 | T4 | `application::handoff::tests::validate_*` |
| R7 | T5 | `application::handoff::tests::import_envelope_when_locked_returns_locked_and_writes_nothing` |
| R8, R9 | T5 | `application::handoff::tests::import_envelope_when_unlocked_encrypts_secrets_and_upserts_by_id` |
| R10 | T6 | `application::handoff::tests::import_and_notify_respects_auto_connect_flag` |
| R11 | T7 | `frontend/src/hooks/useToketeoHandoff.test.tsx` |
| R12 | T8 | manual: second instance focuses window; `tauri.conf.json` scheme |
| R13 | T9 | `application::handoff::tests::error_codes_map` |
| R14 | T7 | `useToketeoHandoff.test.tsx` |
| R15 | T10 | grep review: no HTTP client in `handoff.rs` |
