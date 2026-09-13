# Spec-Driven Development (SDD) — Toketeo

This repository follows **Spec-Driven Development**: every non-trivial change starts with a written specification that is reviewed and approved **before** implementation. The spec is the source of truth; code, tests and tasks derive from it.

## Layout

```
specs/
  <feature-slug>/
    spec.md     # Requirements (R#), Acceptance Criteria (AC#), contracts, edge cases, out of scope
    design.md   # Technical design: layers, data flow, contracts, decisions, risks
    tasks.md    # Ordered tasks (T#), each referencing R#/AC# and the files it touches
```

- `<feature-slug>` is a short kebab-case identifier (e.g. `redis-integration`, `assistant-tools`).
- Directories starting with `_` (e.g. `_template/`) are not validated by the checker.

## Lifecycle

SDD maps onto the agent lifecycle used by this repo:

| Phase | SDD activity |
|-------|--------------|
| `REQUEST` | Capture the problem; open/link an issue |
| `ANALYZE` | Read existing specs/docs; identify affected layers |
| `PLAN` | Write or update `spec.md` + `design.md` + `tasks.md` |
| `REVIEW` | Approve the spec (requirements complete, AC testable) |
| `EXECUTE` | Implement tasks `T#`; **no code before the spec is approved** |
| `VERIFY` | Tests cite `AC#`; run `bun run specs:check` |
| `DOCUMENT` | Update docs and mark spec `Status: Implemented` |
| `COMPLETE` | Close the issue |

## Rules

1. **No implementation without an approved spec.** Trivial changes (typos, docs, CI-only) are exempt — mark the PR checklist “No spec required”.
2. **Requirements and acceptance criteria are numbered** (`R1`, `AC1`). Every `AC#` maps to at least one requirement.
3. **Traceability is mandatory.** `tasks.md` references `R#`/`AC#`; tests reference `AC#`.
4. **The spec is updated before the code**, in the same PR.
5. Run `bun run specs:check` locally and in CI.

## Enforcement

- `.github/workflows/pr-gate.yml` fails a PR that changes `src-tauri/**` or `frontend/src/**` without a `specs/**` change, a `Spec: specs/<feature>/spec.md` line in the PR body, or the `no-spec` label.
- `.github/workflows/ci.yml` runs `bun run specs:check` to validate spec structure.

## Start a spec

Use the `/specify` command (`.opencode/command/specify.md`) or copy `specs/_template/`.
