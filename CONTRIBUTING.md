# Contributing to Toketeo

Thanks for your interest. To keep the codebase stable and reviewable, we enforce a few simple rules.

## Contribution policy

- **Open an issue first.** Every pull request must reference a linked issue (`Fixes #123`). Use the [issue templates](.github/ISSUE_TEMPLATE) for bugs and feature requests.
- **Fork-only contributions.** Do **not** push directly to branches in `crdsyntax/toketeo`. Open pull requests from your own fork. The `main` branch is protected and the PR gate will reject direct pushes.
- **One concern per PR.** Keep changes focused and reviewable.

## Commit messages

Format: `<type>: <module>/<description>`, for example `fix: conexiones/rotar-credencial`. Allowed types: `feat`, `fix`, `chore`, `refactor`, `fixture`, `docs`, `test`, `perf`, `style`, `build`, `ci`. The `type(scope): description` format is rejected.

- One commit contains one type of change; do not mix features, refactors and releases in the same commit.
- The `commit-msg` pre-commit hook enforces the format. Install it with `pre-commit install --hook-type commit-msg`.

## Spec-Driven Development (SDD)

This project is spec-driven: write the spec before the code.

- Non-trivial changes start from a spec under `specs/<feature>/` (`spec.md`, `design.md`, `tasks.md`). See [`specs/README.md`](specs/README.md) and the templates in `specs/_template/`.
- Requirements (`R#`) and acceptance criteria (`AC#`) are numbered and testable; tasks reference them and tests cite `AC#`.
- Trivial changes (docs, CI, typos) may skip the spec by checking “No spec required” in the PR template or using the `no-spec` label.
- The PR gate fails if `src-tauri/**` or `frontend/src/**` change without a `specs/**` update or a `Spec: specs/<feature>/spec.md` line.
- Use the `/specify` command to scaffold a spec, and run `bun run specs:check` before pushing.

## Setup

Dependencies:

- [Bun](https://bun.sh) for the frontend.
- Rust toolchain (rustfmt, clippy) for `src-tauri`.

```sh
# Frontend
cd frontend && bun install

# Install pre-commit hooks (validates your changes before every commit)
pip install pre-commit
pre-commit install
```

## Before you push

Run all checks locally — CI will fail otherwise:

```sh
# Frontend (from frontend/)
bun run lint        # 0 errors expected
bunx tsc -b         # type check
bun run test        # vitest

# Backend (from src-tauri/)
cargo fmt --all -- --check
cargo clippy --lib --all-targets -- -D warnings
cargo test --lib

# Specs (from repo root)
bun run specs:check
```

You can also run the whole set at once with `pre-commit run --all-files`.

## Security

- Never commit secrets, tokens, or signing keys.
- Releases are signed with a standalone signing key; see `AGENTS.md` for the signing workflow used by `scripts/publish-update.ps1`.