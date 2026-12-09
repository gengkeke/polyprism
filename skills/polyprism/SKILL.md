---
name: polyprism
description: Manage Polyprism cross-host visual themes, import VS Code themes with WCAG contrast auto-fix, adjust motion levels, launch the Sidecar Theme Studio, and safely install/verify/rollback/uninstall.
---

# Polyprism Skill

Use this skill when the user wants to inspect Antigravity's theming environment, install or switch Polyprism themes (`ink`, `youlin`, `caomo`, `frost`, or imported `user/themes/*.json`), import VS Code themes, configure optical/backdrop/beam/wallpaper/home/motion options, manage the reconnect daemon, open the Sidecar Theme Studio, diagnose style conflicts, or cleanly uninstall.

## Conversational Workflows

1. **Preflight & Diagnostics**
   ```bash
   node install.mjs doctor
   node install.mjs probe [--smoke-test]
   ```

2. **Install & Relaunch (Cross-Platform Launchers)**
   ```bash
   node install.mjs install --theme ink [--optical prism] [--backdrop gemini] [--beam always] [--motion subtle] [--dry-run] [--no-launcher] [--include-ide]
   node install.mjs relaunch [--dry-run]
   ```

3. **Themes, Optical/Backdrop/Beam/Motion & VS Code Import**
   ```bash
   node install.mjs theme list
   node install.mjs theme check [id]
   node install.mjs theme use <id> [--safe-mode]
   node install.mjs theme optical <prism|solid> [--dry-run]
   node install.mjs theme backdrop <off|gemini|aurora|starfield|waves> [--dry-run]
   node install.mjs theme beam <always|active|off> [--dry-run]
   node install.mjs media list
   node install.mjs media fetch <gemini|deepseek|claude|codex> [--only <preview,loop,intro>]
   node install.mjs theme wallpaper <off|image|video|custom> [--pack <builtin|gemini|deepseek|claude|codex>] [--file <path>] [--opacity <n>] [--blur <n>] [--dry-run]
   node install.mjs theme boot <on|off|replay> [--pack <builtin|gemini|deepseek|claude|codex>] [--volume <0-1>] [--dry-run]
   node install.mjs theme home <on|off> [--dry-run]
   node install.mjs theme locale <zh-CN|en> [--dry-run]
   node install.mjs theme motion <off|subtle|expressive> [--dry-run]
   node install.mjs theme import <path-to-vscode-theme.jsonc> [--id <id>] [--save]
   node install.mjs theme compile <id> [--optical <level>] [--backdrop <mode>] [--motion <level>] [--safe-mode]
   ```

4. **Background Daemon & Sidecar Theme Studio**
   ```bash
   node install.mjs daemon <start|stop|status>
   node install.mjs studio [--port 47119] [--watch]
   ```
   Also bundled natively as an Antigravity sidecar at `sidecars/studio/sidecar.json`.

5. **Verify, Upgrade, Rollback & Uninstall**
   ```bash
   node install.mjs verify [--safe-mode] [--offline]
   node install.mjs upgrade [--dry-run]
   node install.mjs rollback [--list | <snapshot-id>] [--restore-launcher]
   node install.mjs uninstall [--purge-user] [--dry-run]
   ```

## Safety & Coexistence Guardrails

- Never modify `app.asar` or client binary files.
- Never intercept network traffic, read credentials, bypass quotas, or send messages automatically.
- Studio server binds strictly to loopback (`127.0.0.1` / `localhost` / `::1`).
- Respect existing plugin UI markers (`[data-ag-plugin-ui]`, `[data-polyprism-ui]`) and `user/custom.css` marker blocks (`/* __POLYPRISM_START__ */` .. `/* __POLYPRISM_END__ */`).
- Never run `npm run build` (Polyprism is pure zero-build Node ESM).
