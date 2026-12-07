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
