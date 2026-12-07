# Tasks: 2Shell handoff via deep link

- **Spec:** `specs/handoff-deep-link/spec.md`
- **Design:** `specs/handoff-deep-link/design.md`

## Checklist

- [x] **T1** (R1, R2, AC1) — Strict deep-link parser in `src-tauri/src/application/handoff.rs`: scheme, host, version, unique parameter set, token length/charset/decoding.
- [x] **T2** (R3, AC2) — Platform socket path resolution with XDG/tmp/uid fallback and 100-character limit; Windows named pipe.
- [x] **T3** (R4, R5, AC3) — Three-step single-line JSON handshake with 5 s/15 s timeouts and 1 MiB frame bound.
- [ ] **T3.1** (R4, AC3) — Add a test that a response over 1 MiB fails with `PAYLOAD_TOO_LARGE` (currently only the bound is enforced, not covered).
- [x] **T4** (R6, AC11) — `HandoffEnvelope::validate_and_normalize`: protocol, db type, ports, name/host/user bounds, environment normalization, SSH auth type and `keyPath` precedence, `deny_unknown_fields`.
- [ ] **T4.1** (R6, AC11) — Add table-driven tests for out-of-range port, empty name, oversized user/host, unsupported db type and unsupported SSH auth type.
- [x] **T5** (R7, R8, R9, AC4, AC5, AC6) — `import_envelope` + `ConnectionService::import_payload`: unlock gate, encryption, upsert by id, secret merge.
- [x] **T6** (R10, AC7) — `import_and_notify` honors `autoConnect` and reports `CONNECT_FAILED` without deleting the saved row.
- [x] **T7** (R11, R14, AC8) — Frontend `useToketeoHandoff` + `HandoffToast`: listeners, query invalidation, banner and localized errors.
- [ ] **T8** (R12, AC9) — Verify single-instance deep-link forwarding on a packaged build (Linux and Windows): second instance focuses the main window and the first processes the URL.
- [ ] **T9** (R13, AC10) — Add an error-mapping test covering every code in `HandoffError::from_remote` and `handoff_status`.
- [ ] **T10** (R15, AC12) — Review check: no HTTP client or network call in `application/handoff.rs`.
- [x] **T11** (R11) — Document the flow in `docs/agent-context/architecture.md`.
- [ ] **T12** (AC1–AC12) — Annotate existing tests with the `AC#` they cover and update the traceability table.

## Files

| Task | Files |
|------|-------|
| T1–T6, T3.1, T4.1, T9 | `src-tauri/src/application/handoff.rs` |
| T7 | `frontend/src/hooks/useToketeoHandoff.ts`, `frontend/src/components/connections/HandoffToast.tsx`, `frontend/src/hooks/useToketeoHandoff.test.tsx` |
| T8 | `src-tauri/tauri.conf.json`, `src-tauri/src/lib.rs` (verification only) |
| T10 | `src-tauri/src/application/handoff.rs` (review only) |
| T11 | `docs/agent-context/architecture.md` |

## Verification

- [x] `cd src-tauri && cargo fmt --all -- --check`
- [x] `cd src-tauri && cargo clippy --lib --all-targets -- -D warnings`
- [x] `cd src-tauri && cargo test --lib application::handoff::`
- [x] `cd frontend && bun run test -- useToketeoHandoff`
- [x] `bun run specs:check`
- [ ] Manual packaged test: open `toketeo://connect?v=1&token=<43 chars>` with the app closed and with the app open; confirm focus, import and banner on both paths.
