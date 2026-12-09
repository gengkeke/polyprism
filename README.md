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
├── themes/             # Built-in original themes (Ink, Youlin, Caomo, Frost)
├── assets/wallpapers/  # Bundled MIT static image & looping video wallpapers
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
node install.mjs install --theme ink --optical prism --backdrop gemini --beam always --motion subtle

# If Antigravity was launched without CDP debugging, relaunch with --remote-debugging-port=0
node install.mjs relaunch

# 3. Switch themes, dynamic backdrop / composer beam / motion modes, or import any VS Code theme
node install.mjs theme list
node install.mjs theme check
node install.mjs theme use youlin
node install.mjs theme backdrop gemini
node install.mjs theme beam always
node install.mjs theme wallpaper image      # image | video | off | custom --file <path>
node install.mjs media fetch gemini         # Optional: fetch Gemini/DeepSeek/Claude/Codex animation pack verbatim (CC BY-NC-ND 4.0, user-local)
node install.mjs theme wallpaper video --pack gemini --opacity 0.42
node install.mjs theme boot on --pack gemini # Optional launch intro with sound + crossfade (or `theme boot replay`)
node install.mjs theme home on              # Enhanced empty New Chat Home hero & prompt cards
node install.mjs theme locale zh-CN         # Lossless Chinese UI localization (`zh-CN` | `en`, optional `user/i18n.override.json`)
node install.mjs theme motion expressive
node install.mjs theme import ./my-vscode-theme.jsonc --save

# 4. Run optional background auto-reconnect daemon or Theme Studio (with live file watcher)
node install.mjs daemon start
node install.mjs daemon status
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
| `ink` | Ink 双子玄紫 | Dark | Antigravity Gemini Violet abyssal obsidian with crisp violet-cyan glass rims |
| `youlin` | Youlin 幽林 | Dark | Deep pine-charcoal obsidian with misty silver text and jade-emerald caustic glow |
| `caomo` | Caomo 草墨 | Light | Botanical limestone rice-paper surface with inkstone text and forest-moss accents |
| `frost` | Frost 冰霜紫晶 | Light | Cool daylight crystal glass surface with deep slate text and Gemini Royal Violet accents |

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
- `agy-powertools` — animated border-beam & sidebar-beam micro-lighting inspiration (MIT).
- `antigravity-plus` — highlighting the importance of deep Shadow DOM piercing for agent replies.
- `D3Ext/aesthetic-wallpapers` & `mantoufan/yzhanBG` — bundled MIT static image & video wallpaper media (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- `wynneceles/ai-boot-animations` — optional on-demand boot intro & loop wallpaper packs (`gemini`, `deepseek`, `claude`, `codex`) downloaded verbatim into `user/media/packs/` under CC BY-NC-ND 4.0 with loopback streaming & crossfade inspiration.

## License

[MIT](LICENSE)
