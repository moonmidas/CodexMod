# CodexMod

CodexMod is a user-installable mod launcher for the OpenAI Codex desktop app. It launches the official Codex app with Chrome DevTools Protocol enabled, injects a small browser runtime, and loads JavaScript mods from `~/.codexmod/mods/`.

Codex Components is the first bundled mod. It renders structured Codex answers as visual components, polishes tables, adds media previews, and registers native settings rows through CodexMod.

CodexMod does not unpack, patch, repackage, or re-sign `Codex.app`.

CodexMod is meant to stay running. Once launched, mod changes in `~/.codexmod/mods/` and runtime changes in the source checkout are hot reloaded into the existing Codex window.

## Install

Paste this into Codex:

```text
Install CodexMod and Codex Components for me from GitHub:
https://github.com/moonmidas/CodexMod

Please inspect the README and installer first, then run the installer. It should install npm dependencies if needed, install the bundled Codex Components mod into ~/.codexmod/mods/, install the codex-components skill into ~/.codex/skills/, create ~/.codexmod/CodexMod.app, copy a real CodexMod.app bundle into /Applications, and tell me to launch CodexMod from Applications. Do not patch or re-sign Codex.app.
```

Or run directly on macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/moonmidas/CodexMod/main/install.sh | bash
```

Then launch Codex through:

```text
/Applications/CodexMod.app
```

Terminal fallback:

```bash
cd ~/.codexmod/source
npm start
```

Custom Codex path from terminal:

```bash
npm start -- --app /Applications/Codex.app/Contents/MacOS/Codex
```

If Codex is already running with remote debugging enabled:

```bash
npm start -- --no-launch --port 9229
```

Reload a running CodexMod session without restarting Codex:

```bash
npm run reload
```

## What The Installer Does

1. Clones or updates this repository into `~/.codexmod/source`.
2. Runs `npm install` when dependencies are missing.
3. Copies `runtime/mods/codex-components.js` into `~/.codexmod/mods/`.
4. Installs the `codex-components` skill into `~/.codex/skills/codex-components`.
5. Creates `~/.codexmod/CodexMod.app`.
6. Copies a real app bundle to `/Applications/CodexMod.app` so Spotlight and Raycast can index it.
7. Asks any running CodexMod control server to hot reload.
8. Prints the terminal fallback launch command.

It does not patch the app bundle, modify `app.asar`, or run codesign.

## Architecture

1. `bin/codexmod.js` attaches to an existing debug-enabled Codex window when one is already available, otherwise it launches the official Codex executable with `--remote-debugging-port`.
2. `src/injector.js` polls `http://127.0.0.1:<port>/json`, finds Codex renderer targets, and attaches over CDP.
3. The injector installs `runtime/codexmod-runtime.js` and `runtime/codexmod.css` through `Runtime.evaluate` and `Page.addScriptToEvaluateOnNewDocument`.
4. The runtime creates `window.CodexMod`, adds a CodexMod settings button, and loads every enabled `.js` file in `~/.codexmod/mods/`.
5. Mods can register commands, component renderers, DOM observers, output hooks, and structured Settings sections.
6. The injector keeps polling and watching files so reloads, plugin edits, and new renderer targets receive the runtime without reopening Codex.

## Settings

CodexMod adds a CodexMod section inside the native Codex Settings screen. Open it to see:

- Loader controls for the mods folder, active mod count, and reloads.
- Installed mods with enable/disable controls.
- Developer options for live reload, runtime toasts, and DevTools.
- Mod settings registered by installed mods.

Codex Components registers its settings controls there, but CodexMod owns the Settings UI primitives so component styles stay scoped to chat.

## Codex Components

Codex Components renders fenced JSON blocks with language `codex-component`.

```codex-component
{
  "type": "metrics",
  "version": 1,
  "title": "Example Metrics",
  "subtitle": "One compact component",
  "items": [
    { "label": "Visitors", "value": "1.2K", "delta": "last 7 days", "tone": "blue" }
  ]
}
```

Supported component types:

| Type | Best For |
| --- | --- |
| `group` | Combining several components in one surface |
| `metrics` | KPI strips and compact stat tiles |
| `insights` | Short explanation cards |
| `funnel` | Ordered conversion or process steps |
| `bars` | Horizontal comparisons |
| `progress` | Percent completion and status |
| `callouts` | Ranked findings and recommendations |
| `records` | People, accounts, issues, receipts |
| `alerts` | Notes, warnings, success states |
| `comparison` | Options, plans, variants |
| `timeline` | Steps, status, history |
| `quote` | Quotes or testimonials |
| `tags` | Topics, labels, categories |
| `table` | Repeated rows and data grids |
| `recommendations` | Prioritized actions |
| `actions` | Follow-up prompt buttons |
| `choices` | Selectable follow-up options |
| `html` | Experimental custom visuals or mini-tools |

See [docs/examples/all-components.md](docs/examples/all-components.md) for copyable examples.

## Development

```bash
npm install
npm run check
```

## Repository Layout

Keep these folders in the launch repo:

| Path | Why it stays |
| --- | --- |
| `bin/` | CodexMod command-line launcher. |
| `src/` | CDP injector, control server, paths, and seed helpers. |
| `runtime/` | Browser runtime injected into Codex, runtime CSS, tests, and bundled first-party mods. |
| `mods/codex-components/` | Source for the bundled Codex Components mod. |
| `skills/codex-components/` | Agent instructions installed with Codex Components. |
| `scripts/` | Installer, bundle builders, and release checks. |
| `docs/` | Public modding API, safety notes, and component examples. |
| `examples/` | Small example mods for people building their own. |

Do not commit local app copies, worktrees, extracted app bundles, logs, or `node_modules/`.

After changing the renderer bundle, regenerate the bundled CodexMod mod:

```bash
npm run build:components
node scripts/build-codexmod-components.mjs
```

CodexMod owns Settings layout. Mods should register settings schema rows through `api.settings` instead of shipping their own Settings cards, badges, or CSS.

## Safety

CodexMod is intentionally external. It uses the same debugging interface Electron exposes for development and keeps all user mods outside the app bundle. If injection fails, Codex continues running normally.

Use mods you trust. Mods execute inside the Codex renderer and can read or change visible UI state.
