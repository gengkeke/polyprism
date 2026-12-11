/**
 * Zero-dependency standalone HTML/CSS/JS UI for the Polyprism Sidecar Theme Studio.
 * Matches the compact Settings -> Appearance card design in `core/ui-runtime.mjs`.
 * @module sidecars/studio/ui
 */

/**
 * Render the Polyprism Theme Studio web application HTML.
 * @returns {string}
 */
export function renderStudioHtml() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>多棱镜外观设置</title>
  <script src="/preload.js"></script>
  <style>
    :root {
      --pp-bg: var(--background, #0b0f17);
      --pp-panel: var(--card, #111827);
      --pp-elevated: var(--popover, var(--card, #182235));
      --pp-text: var(--foreground, #f1f5f9);
      --pp-muted: var(--muted-foreground, #94a3b8);
      --pp-accent: var(--primary, #9d7bff);
      --pp-accent-fg: var(--primary-foreground, #0d0722);
      --pp-border: var(--border, rgba(148, 163, 184, 0.22));
      --pp-border-soft: color-mix(in srgb, var(--pp-border) 68%, transparent);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Inter", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
      background: var(--pp-bg);
      color: var(--pp-text);
      line-height: 1.45;
      -webkit-font-smoothing: antialiased;
    }
    .pp-wrap {
      max-width: 680px;
      margin: 0 auto;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .pp-card {
      background: var(--pp-panel);
      border: 1px solid var(--pp-border);
      border-radius: 12px;
      padding: 14px 12px 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .pp-set-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .pp-set-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--pp-text);
    }
    .pp-daemon-pill {
      font-size: 11px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--pp-border);
      background: rgba(148, 163, 184, 0.12);
      color: var(--pp-muted);
      flex-shrink: 0;
    }
    .pp-daemon-pill[data-connected="true"] {
      border-color: rgba(52, 211, 153, 0.45);
      background: rgba(16, 185, 129, 0.14);
      color: #34d399;
    }
    .pp-set-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding-top: 8px;
      border-top: 1px solid var(--pp-border-soft);
    }
    .pp-set-row-name {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--pp-text);
      flex-shrink: 0;
    }
    .pp-themes {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: flex-end;
    }
    .pp-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 9px;
      border-radius: 8px;
      border: 1px solid var(--pp-border);
      background: color-mix(in srgb, var(--pp-elevated) 72%, transparent);
      color: var(--pp-text);
      font-size: 12px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease, opacity 140ms ease;
    }
    .pp-chip:hover:not(:disabled) {
      border-color: var(--pp-accent);
      background: color-mix(in srgb, var(--pp-accent) 12%, transparent);
    }
    .pp-chip[data-active="true"] {
      border-color: var(--pp-accent);
      background: color-mix(in srgb, var(--pp-accent) 18%, transparent);
      box-shadow: 0 0 0 1px var(--pp-accent);
      font-weight: 600;
    }
    .pp-chip:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }
    .pp-dot {
      width: 11px;
      height: 11px;
      border-radius: 999px;
      flex-shrink: 0;
      border: 1px solid rgba(128, 128, 128, 0.35);
    }
    .pp-seg {
      display: inline-flex;
      flex-wrap: wrap;
      padding: 2px;
      border-radius: 8px;
      background: rgba(148, 163, 184, 0.12);
      border: 1px solid var(--pp-border-soft);
      gap: 2px;
      justify-content: flex-end;
    }
    .pp-seg-btn {
      padding: 3px 9px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--pp-text);
      font-size: 11.5px;
      font-weight: 500;
      font-family: inherit;
      cursor: pointer;
      opacity: 0.78;
      transition: background 140ms ease, opacity 140ms ease;
    }
    .pp-seg-btn:hover:not(:disabled) {
      opacity: 1;
      background: rgba(148, 163, 184, 0.14);
    }
    .pp-seg-btn[data-active="true"] {
      background: var(--pp-accent);
      color: var(--pp-accent-fg);
      opacity: 1;
      font-weight: 600;
    }
    .pp-seg-btn:disabled {
      opacity: 0.38;
      cursor: not-allowed;
    }
    .pp-pair-box {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .pp-pair-lbl {
      font-size: 11.5px;
      color: var(--pp-muted);
    }
    .pp-sliders {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .pp-slider-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--pp-muted);
    }
    .pp-slider-item input[type="range"] {
      width: 78px;
      accent-color: var(--pp-accent);
      cursor: pointer;
    }
    .pp-result {
      margin-top: 2px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--pp-border-soft);
      background: color-mix(in srgb, var(--pp-bg) 75%, transparent);
    }
    .pp-result[data-kind="error"] {
      border-color: rgba(248, 113, 113, 0.45);
    }
    .pp-result-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
    }
    .pp-result-title {
      font-size: 11px;
      font-weight: 600;
      color: var(--pp-muted);
    }
    .pp-result[data-kind="error"] .pp-result-title {
      color: #f87171;
    }
    .pp-result-close {
      border: none;
      background: transparent;
      color: var(--pp-muted);
      cursor: pointer;
      font-size: 13px;
      line-height: 1;
      padding: 2px 5px;
      border-radius: 4px;
    }
    .pp-result-close:hover {
      color: var(--pp-text);
      background: rgba(148, 163, 184, 0.14);
    }
    .pp-result-pre {
      margin: 0;
      font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
      font-size: 11px;
      color: var(--pp-muted);
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 200px;
      overflow-y: auto;
    }
  </style>
</head>
<body>
  <main id="workbenchRoot" class="pp-wrap"></main>

  <script>
    const root = document.getElementById('workbenchRoot');
    const THEME_ZH = {
      nebula: '星穹',
      aurora: '极夜',
      glade: '曦林',
      mist: '晨岚',
    };
    const PACK_OPTIONS = [
      { id: 'starwind', label: '星风双子' },
      { id: 'gemini', label: '双子少女' },
      { id: 'deepseek', label: '深海弓手' },
      { id: 'claude', label: '月下持剑' },
      { id: 'codex', label: '星空塔罗' },
    ];

    const workbenchState = {
      data: null,
      result: null,
      busy: false,
    };

    async function api(path, body) {
      const opts = body === undefined ? { method: 'GET' } : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      };
      const fetcher =
        window.sidecar && typeof window.sidecar.fetch === 'function'
          ? window.sidecar.fetch
          : window.fetch.bind(window);
      const res = await fetcher(path, opts);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      return data;
    }

    function el(tag, className, text) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function makeSegmentedRow(titleText, attrName, options, currentVal, onSelect) {
      const row = el('div', 'pp-set-row');
      row.appendChild(el('span', 'pp-set-row-name', titleText));
      const seg = el('div', 'pp-seg');
      for (const opt of options) {
        const btn = el('button', 'pp-seg-btn', opt.label);
        btn.type = 'button';
        btn.setAttribute(attrName, opt.value);
        btn.setAttribute('data-active', String(currentVal === opt.value));
        if (opt.title) btn.title = opt.title;
        if (opt.disabled) {
          btn.disabled = true;
        } else {
          btn.onclick = () => onSelect(opt.value);
        }
        seg.appendChild(btn);
      }
      row.appendChild(seg);
      return row;
    }

    function makeSlider(labelPrefix, attrName, min, max, step, value, fmt, onInput, onCommit) {
      const wrap = el('label', 'pp-slider-item');
      const txt = el('span', '', labelPrefix + ' ' + fmt(value));
      const input = document.createElement('input');
      input.type = 'range';
      input.min = min;
      input.max = max;
      input.step = step;
      input.value = String(value);
      input.setAttribute(attrName, 'true');
      input.oninput = () => {
        const val = Number(input.value);
        txt.textContent = labelPrefix + ' ' + fmt(val);
        if (onInput) onInput(val);
      };
      input.onchange = () => {
        if (onCommit) onCommit(Number(input.value));
      };
      wrap.appendChild(txt);
      wrap.appendChild(input);
      return wrap;
    }

    async function runAction(label, promiseFactory, { refreshAfter = true, showResult = false } = {}) {
      if (workbenchState.busy) return;
      workbenchState.busy = true;
      try {
        const res = await promiseFactory();
        if (showResult) {
          workbenchState.result = {
            kind: 'ok',
            title: label,
            text: JSON.stringify(res, null, 2),
          };
        }
        if (refreshAfter) {
          await refresh();
        } else {
          render();
        }
      } catch (err) {
        workbenchState.result = {
          kind: 'error',
          title: label + ' 失败',
          text: err && err.message ? err.message : String(err),
        };
        render();
      } finally {
        workbenchState.busy = false;
      }
    }

    function render() {
      const nodes = [];
      if (!workbenchState.data) {
        const loadingCard = el('section', 'pp-card');
        const head = el('div', 'pp-set-header');
        head.appendChild(el('span', 'pp-set-title', '多棱镜外观'));
        head.appendChild(el('span', 'pp-daemon-pill', '○ 加载中...'));
        loadingCard.appendChild(head);
        nodes.push(loadingCard);
        if (workbenchState.result) {
          nodes.push(renderResultBox());
        }
        root.replaceChildren(...nodes);
        return;
      }

      const { state, themes, packs } = workbenchState.data;
      const cfg = state.config || {};
      const snapshots = Array.isArray(state.snapshots) ? state.snapshots : [];
      const cdpReady = Boolean(state.environment && state.environment.cdpReady);
      const activeThemeId = cfg.activeTheme || 'nebula';
      const activeEntry = themes.find((item) => item.theme && item.theme.id === activeThemeId);
      const activeAppearance = activeEntry && activeEntry.theme ? activeEntry.theme.appearance : 'dark';
      const wpMode = cfg.wallpaperMode || 'off';
      const wpPack = cfg.wallpaperPack || 'starwind';
      const wpOpacity = Number.isFinite(Number(cfg.wallpaperOpacity)) ? Number(cfg.wallpaperOpacity) : 0.72;
      const wpBlur = Number.isFinite(Number(cfg.wallpaperBlur)) ? Number(cfg.wallpaperBlur) : 0;
      const wpScrim = Number.isFinite(Number(cfg.wallpaperScrim)) ? Number(cfg.wallpaperScrim) : 0;
      const locale = cfg.locale === 'en' ? 'en' : 'zh-CN';

      // Card 1: 多棱镜外观 (matches Settings -> Appearance card 1:1)
      const mainCard = el('section', 'pp-card');
      mainCard.setAttribute('data-pp-card', 'appearance');

      const header = el('div', 'pp-set-header');
      header.appendChild(el('span', 'pp-set-title', '多棱镜外观'));
      const pill = el('span', 'pp-daemon-pill', cdpReady ? '● 已连接' : '○ 离线');
      pill.setAttribute('data-connected', String(cdpReady));
      header.appendChild(pill);
      mainCard.appendChild(header);

      // 主题配色
      const themeRow = el('div', 'pp-set-row');
      themeRow.appendChild(el('span', 'pp-set-row-name', '主题配色'));
      const themeChips = el('div', 'pp-themes');
      for (const item of themes) {
        const t = item.theme;
        if (!t) continue;
        const p = t.palette || {};
        const baseColor = (p.surface && p.surface.base) || '#0d0c1d';
        const accentColor = (p.accent && p.accent.primary) || '#9d7bff';
        const chip = el('button', 'pp-chip');
        chip.type = 'button';
        chip.setAttribute('data-pp-theme-id', t.id);
        chip.setAttribute('data-active', String(t.id === activeThemeId));
        chip.title = (t.name || t.id) + ' · WCAG ' + (item.wcag && item.wcag.ok ? 'AA' : 'WARN');

        const dot = el('span', 'pp-dot');
        dot.style.background = 'linear-gradient(135deg, ' + baseColor + ' 55%, ' + accentColor + ' 55%)';
        chip.appendChild(dot);
        chip.appendChild(el('span', '', THEME_ZH[t.id] || t.name || t.id));
        chip.onclick = () =>
          runAction('切换主题', () =>
            api('/api/theme/use', { themeId: t.id, safeMode: Boolean(cfg.safeMode) })
          );
        themeChips.appendChild(chip);
      }
      themeRow.appendChild(themeChips);
      mainCard.appendChild(themeRow);

      // 跟随系统
      mainCard.appendChild(
        makeSegmentedRow(
          '跟随系统',
          'data-pp-follow-system',
          [
            { value: 'off', label: '关闭' },
            { value: 'on', label: '开启' },
          ],
          cfg.followSystem ? 'on' : 'off',
          (val) =>
            runAction('跟随系统', () =>
              api('/api/theme/system', {
                followSystem: val === 'on',
                lightTheme: cfg.lightTheme || 'mist',
                darkTheme: cfg.darkTheme || 'nebula',
              })
            )
        )
      );

      // 日夜配对（开启跟随系统后展开）
      if (cfg.followSystem) {
        const pairRow = el('div', 'pp-set-row');
        pairRow.appendChild(el('span', 'pp-set-row-name', '日夜配对'));
        const pairBox = el('div', 'pp-pair-box');

        const buildPairGroup = (lblText, attrName, polarity, currentId) => {
          pairBox.appendChild(el('span', 'pp-pair-lbl', lblText));
          const seg = el('div', 'pp-seg');
          for (const item of themes.filter((entry) => entry.theme && entry.theme.appearance === polarity)) {
            const t = item.theme;
            const btn = el('button', 'pp-seg-btn', THEME_ZH[t.id] || t.name || t.id);
            btn.type = 'button';
            btn.setAttribute(attrName, t.id);
            btn.setAttribute('data-active', String(currentId === t.id));
            btn.onclick = () =>
              runAction('日夜配对', async () => {
                const body =
                  polarity === 'light'
                    ? { followSystem: true, lightTheme: t.id, darkTheme: cfg.darkTheme || 'nebula' }
                    : { followSystem: true, lightTheme: cfg.lightTheme || 'mist', darkTheme: t.id };
                await api('/api/theme/system', body);
                if (activeAppearance === polarity) {
                  await api('/api/theme/use', { themeId: t.id, safeMode: Boolean(cfg.safeMode) });
                }
              });
            seg.appendChild(btn);
          }
          pairBox.appendChild(seg);
        };

        buildPairGroup('日间', 'data-pp-light-theme', 'light', cfg.lightTheme || 'mist');
        buildPairGroup('夜间', 'data-pp-dark-theme', 'dark', cfg.darkTheme || 'nebula');
        pairRow.appendChild(pairBox);
        mainCard.appendChild(pairRow);
      }

      // 背景动效
      mainCard.appendChild(
        makeSegmentedRow(
          '背景动效',
          'data-pp-backdrop',
          [
            { value: 'off', label: '关闭' },
            { value: 'gemini', label: '双子座' },
            { value: 'aurora', label: '极光' },
            { value: 'starfield', label: '星轨' },
            { value: 'waves', label: '光波' },
          ],
          cfg.backdropMode || 'gemini',
          (mode) => runAction('背景动效', () => api('/api/theme/backdrop', { mode }))
        )
      );

      // 背景壁纸
      mainCard.appendChild(
        makeSegmentedRow(
          '背景壁纸',
          'data-pp-wallpaper',
          [
            { value: 'off', label: '关闭' },
            { value: 'image', label: '静图' },
            { value: 'video', label: '动态视频' },
          ],
          wpMode === 'custom' ? 'image' : wpMode,
          (mode) =>
            runAction('背景壁纸', () => api('/api/theme/wallpaper', { mode, pack: wpPack }))
        )
      );

      // 壁纸素材 & 画面调节（非关闭时展示）
      if (wpMode !== 'off') {
        const packReadyMap = {};
        for (const p of packs || []) {
          packReadyMap[p.id] =
            wpMode === 'video'
              ? Boolean(p.readyLoop)
              : wpMode === 'image'
                ? Boolean(p.readyPreview)
                : Boolean(p.readyPreview || p.readyLoop || p.readyIntro);
        }
        const hasInventory = Array.isArray(packs) && packs.length > 0;
        mainCard.appendChild(
          makeSegmentedRow(
            '壁纸素材',
            'data-pp-pack',
            PACK_OPTIONS.map((p) => {
              const ready = !hasInventory || Boolean(packReadyMap[p.id]);
              return {
                value: p.id,
                label: p.label,
                disabled: !ready,
                title: ready ? p.label : '素材包文件缺失',
              };
            }),
            wpPack,
            (pack) =>
              runAction('壁纸素材', () => api('/api/theme/wallpaper', { mode: wpMode, pack }))
          )
        );

        const tuneRow = el('div', 'pp-set-row');
        tuneRow.appendChild(el('span', 'pp-set-row-name', '画面调节'));
        const sliders = el('div', 'pp-sliders');
        sliders.appendChild(
          makeSlider(
            '透明度',
            'data-pp-wp-opacity',
            '0.10',
            '1',
            '0.05',
            wpOpacity,
            (v) => Math.round(v * 100) + '%',
            null,
            (val) =>
              runAction('壁纸透明度', () =>
                api('/api/theme/wallpaper', {
                  mode: wpMode,
                  pack: wpPack,
                  opacity: val,
                  blur: wpBlur,
                  scrim: wpScrim,
                })
              )
          )
        );
        sliders.appendChild(
          makeSlider(
            '模糊',
            'data-pp-wp-blur',
            '0',
            '16',
            '1',
            wpBlur,
            (v) => Math.round(v) + 'px',
            null,
            (val) =>
              runAction('壁纸模糊', () =>
                api('/api/theme/wallpaper', {
                  mode: wpMode,
                  pack: wpPack,
                  opacity: wpOpacity,
                  blur: val,
                  scrim: wpScrim,
                })
              )
          )
        );
        sliders.appendChild(
          makeSlider(
            '底罩',
            'data-pp-wp-scrim',
            '0',
            '0.85',
            '0.05',
            wpScrim,
            (v) => Math.round(v * 100) + '%',
            null,
            (val) =>
              runAction('壁纸底罩', () =>
                api('/api/theme/wallpaper', {
                  mode: wpMode,
                  pack: wpPack,
                  opacity: wpOpacity,
                  blur: wpBlur,
                  scrim: val,
                })
              )
          )
        );
        tuneRow.appendChild(sliders);
        mainCard.appendChild(tuneRow);
      }

      // 开屏动画
      const bootRow = makeSegmentedRow(
        '开屏动画',
        'data-pp-boot',
        [
          { value: 'on', label: '开启' },
          { value: 'off', label: '关闭' },
        ],
        cfg.bootEnabled ? 'on' : 'off',
        (val) =>
          runAction('开屏动画', () =>
            api('/api/theme/boot', { enabled: val === 'on', pack: wpPack })
          )
      );
      const bootSeg = bootRow.querySelector('.pp-seg');
      if (bootSeg) {
        const replayBtn = el('button', 'pp-seg-btn', '重播');
        replayBtn.type = 'button';
        replayBtn.setAttribute('data-pp-boot-replay', 'true');
        replayBtn.onclick = () =>
          runAction('重播开屏动画', () => api('/api/theme/boot', { replay: true, pack: wpPack }), {
            refreshAfter: false,
          });
        bootSeg.appendChild(replayBtn);
      }
      mainCard.appendChild(bootRow);

      // 界面语言
      mainCard.appendChild(
        makeSegmentedRow(
          '界面语言',
          'data-pp-locale',
          [
            { value: 'zh-CN', label: '中文' },
            { value: 'en', label: 'English' },
          ],
          locale,
          (loc) => runAction('界面语言', () => api('/api/theme/locale', { locale: loc }))
        )
      );

      nodes.push(mainCard);

      // Card 2: 系统与维护
      const toolsCard = el('section', 'pp-card');
      toolsCard.setAttribute('data-pp-card', 'system');

      const toolsHead = el('div', 'pp-set-header');
      toolsHead.appendChild(el('span', 'pp-set-title', '系统与维护'));
      toolsCard.appendChild(toolsHead);

      toolsCard.appendChild(
        makeSegmentedRow(
          '安全模式',
          'data-pp-safe-mode',
          [
            { value: 'off', label: '关闭' },
            { value: 'on', label: '开启' },
          ],
          cfg.safeMode ? 'on' : 'off',
          (val) =>
            runAction('安全模式', () =>
              api('/api/theme/use', { themeId: activeThemeId, safeMode: val === 'on' })
            )
        )
      );

      const actionRow = el('div', 'pp-set-row');
      actionRow.appendChild(el('span', 'pp-set-row-name', '维护工具'));
      const actionChips = el('div', 'pp-themes');

      const verifyBtn = el('button', 'pp-chip', '状态检测');
      verifyBtn.type = 'button';
      verifyBtn.setAttribute('data-pp-verify', 'true');
      verifyBtn.onclick = () =>
        runAction(
          '状态检测',
          () => api('/api/verify', { safeMode: Boolean(cfg.safeMode) }),
          { refreshAfter: false, showResult: true }
        );

      const rollbackBtn = el('button', 'pp-chip', '回滚快照 (' + snapshots.length + ')');
      rollbackBtn.type = 'button';
      rollbackBtn.setAttribute('data-pp-rollback', 'true');
      rollbackBtn.disabled = snapshots.length === 0;
      rollbackBtn.onclick = () =>
        runAction('回滚快照', () => api('/api/rollback', {}), { showResult: true });

      const refreshBtn = el('button', 'pp-chip', '刷新');
      refreshBtn.type = 'button';
      refreshBtn.onclick = () => refresh();

      actionChips.appendChild(verifyBtn);
      actionChips.appendChild(rollbackBtn);
      actionChips.appendChild(refreshBtn);
      actionRow.appendChild(actionChips);
      toolsCard.appendChild(actionRow);

      if (workbenchState.result) {
        toolsCard.appendChild(renderResultBox());
      }

      nodes.push(toolsCard);
      root.replaceChildren(...nodes);
    }

    function renderResultBox() {
      const box = el('div', 'pp-result');
      box.setAttribute('data-kind', workbenchState.result.kind || 'ok');
      const head = el('div', 'pp-result-head');
      head.appendChild(el('span', 'pp-result-title', workbenchState.result.title || '输出'));
      const closeBtn = el('button', 'pp-result-close', '×');
      closeBtn.type = 'button';
      closeBtn.onclick = () => {
        workbenchState.result = null;
        render();
      };
      head.appendChild(closeBtn);
      box.appendChild(head);
      box.appendChild(el('pre', 'pp-result-pre', workbenchState.result.text || ''));
      return box;
    }

    async function refresh() {
      try {
        const [, state, themesRes, packsRes] = await Promise.all([
          api('/api/health'),
          api('/api/state'),
          api('/api/themes'),
          api('/api/media/packs'),
        ]);
        workbenchState.data = {
          state,
          themes: themesRes.themes || [],
          packs: packsRes.packs || [],
        };
        render();
      } catch (err) {
        workbenchState.result = {
          kind: 'error',
          title: '加载失败',
          text: err && err.message ? err.message : String(err),
        };
        render();
      }
    }

    render();
    refresh();
  </script>
</body>
</html>
`;
}
