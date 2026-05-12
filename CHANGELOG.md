# Changelog

## 0.2.1 - 2026-05-11

- Reintroduced CodexMod as the CDP-based launcher and mod system.
- Bundled Codex Components as the first CodexMod mod in `runtime/mods/codex-components.js`.
- Added a CodexMod Settings extension point so mods can register structured settings sections rendered by CodexMod.
- Hardened the Settings boundary: CodexMod owns native Settings rows and Codex Components no longer ships Settings UI or Settings CSS.
- Reworked the installer and README around external injection instead of app patching.

## 0.2.0 - 2026-05-10

- Reset the public component schema around direct component types: `group`, `metrics`, `insights`, `funnel`, `bars`, `progress`, `callouts`, `records`, `alerts`, `comparison`, `timeline`, `quote`, `tags`, `table`, `recommendations`, `actions`, `choices`, and `html`.
- Replaced the old container-first output model with direct component rendering and recursive `group` composition.
- Replaced guided option output with `choices`.
- Replaced custom visual output with the experimental `html` component and a single `code` field.
- Updated the settings prompt contract, onboarding copy, skill, README, and examples to teach the v0.2 schema.

## 0.1.1 - 2026-05-10

- Added a first-run Codex Components onboarding panel in the settings page.
- Added startup and hourly GitHub manifest update checks.
- Added an update button that appears when the published manifest version is newer than the installed renderer version and inserts a safe self-update prompt.

## 0.1.0 - 2026-05-09

- Added the first packaged Codex Components renderer with dashboard, intake card, HTML widget, table polish, link preview, video preview, theme-aware colors, and automatic prompt-contract injection controls.
- Added the first macOS installer path for Codex Components.
