# Building SocialVault

The app is plain Electron, so "building" just means pairing the `app/` folder with an Electron runtime for the target OS. The scripts in `build/` do that. They need Python 3 and `unzip`, plus the matching Electron release zip placed in `build/`.

## 1. Get the Electron runtimes

Download the Electron 45.8.2 releases that match the versions you want to ship and put them in `build/`:

- macOS (Apple silicon): `electron-v45.8.2-darwin-arm64.zip` → save as `build/e.zip`
- Windows (x64): `electron-v45.8.2-win32-x64.zip` → save as `build/win.zip`

From <https://github.com/electron/electron/releases/tag/v45.8.2>. Verify against that release's `SHASUMS256.txt`.

## 2. Icons (optional)

`build/icon.js` renders the app icons from a vector (needs a Chromium available to Playwright, or just reuse `app/icon.png`). You can skip this and ship the committed `app/icon.png`.

## 3. Package

```bash
# macOS .app (ad-hoc signed with rcodesign if available)
python3 build/pack.py      # → build/sv.zip  containing SocialVault.app

# Windows folder
python3 build/packwin.py   # → build/sv-win.zip containing SocialVault-Windows/
```

Attach the resulting zips to a GitHub Release so users can download them directly.

## Notes

- macOS signing uses [`apple-codesign`](https://github.com/indygreg/apple-platform-rs) (`rcodesign`) for an ad-hoc signature, which is enough to run locally; it is **not** notarized, so first launch needs right-click → Open.
- The Windows build is unsigned; SmartScreen warns once.
- `build/ext.pem` (the extension's private signing key) is intentionally **not** in this repo. The extension's public `key` is embedded in `app/plugin/manifest.json`, which keeps a stable extension ID when loaded unpacked. If you want to publish the extension to the Chrome Web Store, generate your own key.
