# SocialVault

A private, on-device vault for people who run **multiple X (Twitter) accounts**. Keep each account's X login, email, both passwords, 2FA codes and notes in one place. Everything is encrypted on your own computer and **nothing is ever sent to the cloud** — the app makes no internet connections at all.

Runs on **macOS** and **Windows**. Built with Electron, no backend.

![Accounts](docs/02-accounts.png)

## Why

If you manage several X accounts, each one has its own username, email, X password and email password. Spreadsheets and notes apps either live in the cloud or are a mess. SocialVault keeps it all local and encrypted, with a clean card per account.

## Features

- **One encrypted vault**, unlocked by a master password (AES-256-GCM; the key is derived with scrypt). Optional Touch ID on macOS.
- **Custom groups (folders)**: make your own folders — Gmail, X, Facebook, clients, anything — recolour and rename them, and file each entry under one. Fully optional.
- **Not only X**: an entry can be any login. Leave the X username blank and it becomes a plain name + email + password entry, so Gmail or Facebook logins fit alongside your X accounts.
- **A card per account**: X username, display name, avatar, follower count, email, X password, email password, TOTP 2FA (live 6-digit codes), phone, recovery email, backup codes, notes, tags, and which browser profile it lives in.
- **Passwords are optional** — store as little or as much as you want.
- **One-click open**: launch any account straight into its own Chrome or Brave profile.
- **Browser collector plugin**: a bundled MV3 extension reads the signed-in account from each Chrome/Brave profile (username, name, avatar, followers, and the email when X exposes it) and sends it to the app over `127.0.0.1` only.
- **Import passwords** from the CSV that Chrome and Brave export themselves, then delete the file from within the app.
- **Merge across machines, no cloud**: export an encrypted backup on one computer and merge it into the vault on another. Merge never overwrites what's already there.
- Auto-lock on idle, sleep and screen lock. Clipboard clears secrets after 30 seconds. Daily encrypted backups (last 10 kept).

![Dark mode](docs/04-dark.png)

## What the plugin can and can't collect

Browsers do **not** let any extension read saved passwords, and SocialVault deliberately does **not** touch the browser's encrypted password store. So:

- **Collected automatically**: username, display name, avatar, follower count, browser profile, and the account email when X shows it on screen.
- **Not automatic**: passwords. Get them in via **Import passwords** (the browser's own CSV export) or type them in. Every password field is optional.

## Install

### From a release (recommended for non-developers)
Download the build for your OS from the [Releases](../../releases) page, unzip it, and run it.

- **macOS**: move `SocialVault.app` into Applications and open it. It's ad-hoc signed, so on first launch right-click → Open.
- **Windows**: run `SocialVault.exe`. It isn't code-signed, so Windows SmartScreen shows a warning once → **More info → Run anyway**.

### From source
Requires Node.js 18+.

```bash
npm install     # installs Electron
npm start       # runs the app
npm test        # runs the unit tests
```

## Collecting accounts

1. In the app, open **Collect** and click **Collect** next to a browser profile.
2. The first time in each profile, add the plugin (one-time, ~20 seconds): open `chrome://extensions` (or `brave://extensions`), turn on **Developer mode**, and drag in the `Browser Plugin` folder the app creates in your home folder (`~/SocialVault/Browser Plugin`, or `C:\Users\<you>\SocialVault\Browser Plugin`).
3. The profile opens X, the plugin reads the signed-in account, and it appears in your vault. **Collect from all** then does every connected profile in one click.

## Moving data between computers (no cloud)

1. On computer A: **Settings → Save backup** → one encrypted `.svault` file.
2. Carry it over by USB stick or any local copy. It needs the master password to open.
3. On computer B: **Settings → Merge in another vault** → choose the file, enter A's master password. Its accounts are added; nothing already present is overwritten.

## Building installable packages

The `build/` scripts download the matching Electron runtime and assemble the apps. See [BUILD.md](BUILD.md).

## Security notes

- The vault file is `AES-256-GCM`. A random data key encrypts the contents; your master password (stretched with scrypt, N=2¹⁷) encrypts only that data key, so changing your password re-wraps the key without re-encrypting everything.
- The app window can load only the app's own files — no remote content, and all network requests from it are blocked.
- The local bridge listens on `127.0.0.1:47831`, checks the extension's origin and the `Host` header, hands out no stored passwords, and pairs each profile with a one-time code.
- There is **no password recovery**. If you lose the master password, the vault cannot be opened.

## Layout

```
app/
  src/        Electron main process, vault crypto, local bridge, TOTP, CSV
  renderer/   The UI (no framework)
  plugin/     The Chrome/Brave MV3 collector extension
build/        Packaging scripts (macOS + Windows)
test/         Unit tests and an end-to-end Electron test
```

## License

MIT — see [LICENSE](LICENSE).
