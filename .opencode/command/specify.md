---
description: Create or update a Spec-Driven Development spec under specs/ for the requested feature
---

Follow Spec-Driven Development as described in `specs/README.md`.

Feature: $ARGUMENTS

Steps:
1. Derive a kebab-case `<feature-slug>` from the feature name.
2. Read `specs/_template/spec.md`, `design.md`, and `tasks.md`.
3. Read `docs/agent-context/` and the affected modules before writing.
4. Create `specs/<feature-slug>/spec.md`, `design.md`, and `tasks.md` from the templates.
5. Fill in: numbered Requirements (`R1…`), testable Acceptance Criteria (`AC1…`), contracts/interfaces, edge cases, out of scope, and the traceability table. Each task references `R#`/`AC#`.
6. Run `bun run specs:check`.
7. Stop and ask for approval. Do not implement.
