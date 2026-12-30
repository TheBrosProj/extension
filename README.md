# Notes extension

Manifest V3 Chrome extension for the [Notes](https://github.com/TheBrosProj/notes) app at https://prod.nandanvarma.com.

## What it does

- **Sign in with Google** (same Firebase project as the web app). No passwords.
- **Right-click a selection** → *Send to Notes* (saves a note with the page URL as source) or *Add to Notes tasks*.
- **Popup**: quick-capture a note or task (pre-filled with the page's selected text), see your 5 most recent notes, links to the web app.
- **Site blocklist**: edit the same blocklist the web app uses. Optional: turn on "Block these sites in this browser" to show an overlay on listed sites. This asks for permission to run on all sites only when you switch it on.

## Permissions

`activeTab`, `scripting` (read the selection of the current tab when the popup opens), `contextMenus`, `identity` (Google sign-in), `storage`. Host access is only `https://prod.nandanvarma.com/*`; all-sites access is an *optional* permission requested for the blocker.

## Auth

`chrome.identity.launchWebAuthFlow` obtains a Google ID token (OIDC), which is exchanged with Firebase's REST API (`accounts:signInWithIdp`) for a Firebase ID token + refresh token. The ID token (1 h) lives in `chrome.storage.session`; the refresh token lives in `chrome.storage.local` (not exposed to content scripts, which only ever talk to the service worker). Tokens are refreshed via `securetoken.googleapis.com`. No Firebase SDK and no remotely hosted code.

## Setup

Requires Node 22+ and pnpm (version pinned in `package.json`).

```sh
pnpm install
pnpm build        # compiles src/ with tsc and copies static/ into dist/
pnpm typecheck
pnpm lint
```

Before sign-in works, set `GOOGLE_OAUTH_CLIENT_ID` in `src/config.ts` (see below).

### Console setup (once)

1. Google Cloud console (project behind Firebase `thebrosproj`) → APIs & Services → Credentials → create an OAuth client of type **Web application**. Add the authorized redirect URI `https://<extension-id>.chromiumapp.org/` (the extension ID is shown on `chrome://extensions`; the popup/worker can print it with `chrome.identity.getRedirectURL()`).
2. Put that client ID in `src/config.ts`.
3. Firebase console → Authentication → Sign-in method: Google must be enabled (it already is for the web app). If the OAuth client is not the one Firebase created, add its client ID under Google → Web SDK configuration → whitelist client IDs.
4. To keep the extension ID (and so the redirect URI) stable between unpacked and Web Store builds, add a `"key"` to `static/manifest.json` (the Web Store developer dashboard shows the public key), or register the Web Store ID's redirect URI as well.

### Load unpacked

`pnpm build`, open `chrome://extensions`, enable Developer mode, **Load unpacked**, pick `dist/`. Rebuild and press reload on the extension after changes.

### Chrome Web Store zip

```sh
pnpm zip   # builds, then writes notes-extension-<version>.zip (needs the `zip` command)
```

Bump `version` in `static/manifest.json` (and `package.json`) before each upload.

## Layout

```
src/background.ts   service worker: context menus, blocker registration, messages
src/popup.ts        popup UI (plain DOM, no framework)
src/blocker.ts      content script for the optional blocklist overlay
src/auth.ts         Google -> Firebase sign-in, token storage and refresh
src/api.ts          Notes API client (Bearer Firebase ID token)
src/blocklist.ts    blocklist cache and matching
static/             manifest.json, popup.html/css, icon (copied to dist/)
```
