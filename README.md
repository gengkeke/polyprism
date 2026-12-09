# Polyprism

> **One prism, every harness.**  
> Cross-host visual skins for AI-native dev tools — themes, motion, typography and micro-interactions that feel native on Antigravity, DeepSeek Harness and beyond.

[简体中文](README.zh-CN.md)

## Overview

Polyprism separates **semantic design tokens** (`theme.json`) from **host-specific CSS variables and DOM adapters** (`hosts/<host>/`). Instead of hardcoding selectors and colors per client, themes compile cleanly into native host CSS variables, anti-FOUC bootstrap scripts, and Shadow DOM piercing styles.

### Architecture

```text
polyprism/
├── core/               # Zero-build Node ESM engine (schema, WCAG, compiler, CDP, injector)
├── hosts/
│   └── antigravity/    # Antigravity HostAdapter, CSS variable mapping & selector patches
├── themes/             # Built-in original themes (Ink, Ember, Frost, Sand)
├── user/               # User config, custom CSS marker blocks, probe reports (gitignored)
├── cli/                # CLI subcommands (probe, etc.)
├── skills/polyprism/   # Antigravity plugin skill contract
├── plugin.json         # Antigravity plugin manifest
└── install.mjs         # Unified lifecycle & theme CLI (Node >= 22)
```

## Quick Start (Phase 2)

Requires **Node.js >= 22** (zero runtime dependencies).

```bash
# 1. Check environment, launchers, sibling plugins, and CDP status
node install.mjs doctor

# 2. Install & apply a theme (non-destructive launcher setup across Windows/macOS/Linux)
node install.mjs install --theme ink --motion subtle

# If Antigravity was launched without CDP debugging, relaunch with --remote-debugging-port=0
node install.mjs relaunch

# 3. Switch themes, adjust motion, or import any VS Code theme (.json/.jsonc)
node install.mjs theme list
node install.mjs theme check
node install.mjs theme use ember
node install.mjs theme motion expressive
node install.mjs theme import ./my-vscode-theme.jsonc --save

# 4. Launch the localhost Theme Studio (with live file watcher)
node install.mjs studio --watch

# 5. Verify, upgrade, roll back, or cleanly uninstall
node install.mjs verify
node install.mjs verify --safe-mode
node install.mjs upgrade
node install.mjs rollback --list
node install.mjs uninstall
```

## Built-in Themes

| ID | Name | Appearance | Character |
|---|---|---|---|
| `ink` | Ink | Dark | Deep obsidian-blue ink with crisp silver text and prism cyan accents |
| `ember` | Ember | Dark | Warm espresso charcoal with cream text and amber-terracotta accents |
| `frost` | Frost | Light | Cool porcelain surface with deep slate text and cobalt accents |
| `sand` | Sand | Light | Warm parchment surface with ink-brown text and forest-ochre accents |

## Safety & Compliance Redlines

Polyprism is strictly a local visual theming tool. It **will never**:

- Modify `app.asar` or client binaries (preserves code signatures and survives updates).
- Intercept, proxy, or modify network requests.
- Read, store, or transmit user credentials, tokens, or conversation data.
- Bypass usage quotas, rate limits, or permission checks.
- Automatically send messages or trigger agent actions on the user's behalf.

## Inspiration & Acknowledgements

Polyprism is an independent MIT-licensed implementation inspired by community engineering and visual craft across the Antigravity ecosystem:

- `chuanban-antigravity-theme-patch` — `core/` vs `user/` separation, lifecycle CLI design, marker-block coexistence, and compliance redlines.
- `antigravity-theme-studio` — anti-FOUC CDP bootstrap, WCAG contrast auditing, and native appearance yielding.
- `obsidian-prism` — high-craft optical visual polish and theme variable syncing across embedded frames.
- `antigravity-plus` — highlighting the importance of deep Shadow DOM piercing for agent replies.

## License

[MIT](LICENSE)
