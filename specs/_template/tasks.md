# Tasks: <feature name>

- **Spec:** `specs/<feature-slug>/spec.md`
- **Design:** `specs/<feature-slug>/design.md`

Each task references the requirement(s) and acceptance criteria it satisfies, and the files it touches.

## Checklist

- [ ] **T1** (R1, AC1) — <task description>
  - Files: `src-tauri/src/...`, `frontend/src/...`
  - Tests: `<test name citing AC1>`
- [ ] **T2** (R2, AC2) — <task description>
  - Files: `...`
  - Tests: `...`

## Verification

- [ ] All acceptance criteria (AC#) have a passing test.
- [ ] `cd frontend && bun run lint && bunx tsc -b && bun run test`
- [ ] `cd src-tauri && cargo fmt --all -- --check && cargo clippy --lib --all-targets -- -D warnings && cargo test --lib`
- [ ] `bun run specs:check`
