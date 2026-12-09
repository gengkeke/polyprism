# Third-Party Notices

Polyprism bundles the following permissive-licensed community wallpaper assets for offline/local use inside Antigravity:

## 1. Built-in Static Image Wallpaper (`assets/wallpapers/starry-purple.jpg`)
- **Upstream Repository**: https://github.com/D3Ext/aesthetic-wallpapers (`images/fishing_stars.jpg`)
- **License**: MIT License

## 2. Built-in Dynamic Video Wallpaper (`assets/wallpapers/forest-rain.mp4`)
- **Upstream Repository**: https://github.com/mantoufan/yzhanBG (`docs/bg/3.mp4`)
- **License**: MIT License

## 3. On-Demand User Animation & Wallpaper Packs (Downloaded Strictly Local to `user/media/packs/`)
Polyprism does **not** redistribute or bundle these files in this MIT repository. When a user explicitly runs `node install.mjs media fetch <pack>`, Polyprism downloads the upstream preview/loop/intro files verbatim alongside their upstream `LICENSE.md` into `user/media/packs/<pack>/`:
- **Upstream Repository**: https://github.com/wynneceles/ai-boot-animations (`antigravity/`, `deepseek/`, `claude/`, `codex/`)
- **Media Assets License**: **CC BY-NC-ND 4.0** (no commercial use, no derivative modifications/re-distribution; see `assets/LICENSE.md` and `CREDITS.md` inside each upstream pack directory).

## 4. Antigravity Chinese Localization Dictionary (`hosts/antigravity/i18n/zh-CN.json`)
- **Upstream Repository**: https://github.com/Anarcadia/chuanban-antigravity-theme-patch (`core/i18n.json`)
- **License**: MIT License (Copyright (c) 2026 忒修斯的船板 (Anarcadia))
