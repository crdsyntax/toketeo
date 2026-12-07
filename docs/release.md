# Release process

## Supported platforms

| Platform | Bundle | Updater key |
|---|---|---|
| Windows x86_64 | MSI | `windows-x86_64` |
| Linux x86_64 | deb | `linux-x86_64` |

macOS is not published until a signed build and runner exist.

## Version bump

Update the four manifests in the same commit:

- `package.json`
- `frontend/package.json` (only if the frontend version is published independently; currently `0.0.0`)
- `src-tauri/Cargo.toml`
- `src-tauri/tauri.conf.json`

`src-tauri/tauri.conf.json` uses `bundle.targets = "all"`; each build host produces its native bundles.

## Build

Windows (PowerShell):

```powershell
./scripts/release.ps1 -Version 0.5.86 -Notes "..." -Bundles msi
```

Linux:

```bash
cd src-tauri
cargo tauri build --bundles deb
```

## Publish

`scripts/publish-update.ps1` signs each artifact and writes `update-dist/latest.json`. It accepts both `windows-x86_64` and `linux-x86_64` artifacts.

Rules:

- Never publish a manifest that drops a platform present in the previous manifest; document the removal in the release notes first.
- Every entry needs a non-empty `url` and `signature`.
- Keep the previous `latest.json` as `latest.json.bak` until the new artifacts are verified.
- Verify that each URL downloads the expected artifact and that its hash matches the signed file.

## Current state (0.5.85)

`update-dist/latest.json` contains only `linux-x86_64`. The Windows MSI for 0.5.85 has not been published, so Windows installations remain on 0.5.82. Publish the MSI and regenerate the manifest with both entries before announcing 0.5.85 as complete.

## Dependency audit allowlist

`cargo audit` runs in CI after a `cargo update` of the lockfile. The remaining advisories are explicitly ignored because the affected crates are pinned by upstream dependencies:

| Advisory | Crate | Pinned by | Follow-up |
|---|---|---|---|
| RUSTSEC-2026-0459 | `libsqlite3-sys` 0.30 | `sqlx` 0.8 | Upgrade to `sqlx` 0.9 (libsqlite3-sys >= 0.39) |
| RUSTSEC-2023-0071 | `rsa` 0.9 / 0.10.0-rc | `russh` 0.62 | Upgrade to `russh` >= 0.65 |
| RUSTSEC-2026-0492, RUSTSEC-2026-0495 | `russh` 0.62 | direct dependency | Upgrade to `russh` >= 0.65 and adapt `src-tauri/src/ssh` |
| RUSTSEC-2026-0346, RUSTSEC-2026-0349 | `rustls` 0.21 | `tiberius` 0.12 | Upgrade to a `tiberius` release using rustls 0.23 |
| RUSTSEC-2026-0098, RUSTSEC-2026-0099, RUSTSEC-2026-0104, RUSTSEC-2026-0382 | `rustls-webpki` 0.101 | `tiberius` 0.12 | Same as above |

The allowlist must be reviewed when any of those three dependencies is upgraded. New advisories are not ignored and fail the job.
