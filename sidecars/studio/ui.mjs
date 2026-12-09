/**
 * Zero-dependency standalone HTML/CSS/JS UI for the Polyprism Sidecar Theme Studio.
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
  <style>
    :root {
      --bg: #0b0f17;
      --panel: #111827;
      --elevated: #182235;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-fg: #07131f;
      --border: #263244;
      --ok: #34d399;
      --warn: #fbbf24;
      --err: #f87171;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Inter", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px 24px;
      border-bottom: 1px solid var(--border);
      background: var(--panel);
    }
    h1 { margin: 0; font-size: 18px; letter-spacing: -0.01em; }
    .subtitle { color: var(--muted); font-size: 12px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--elevated);
    }
    .badge.ok { color: var(--ok); border-color: rgba(52, 211, 153, 0.35); }
    main {
      max-width: 1040px;
      margin: 0 auto;
      padding: 24px;
      display: grid;
      gap: 20px;
    }
    section {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 18px;
    }
    h2 { margin: 0 0 12px; font-size: 15px; }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    button, select {
      background: var(--elevated);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 13px;
      cursor: pointer;
    }
    button.primary {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
      font-weight: 600;
    }
    button:hover { opacity: 0.92; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 12px;
    }
    .card {
      background: var(--elevated);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .card.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .swatches { display: flex; gap: 6px; }
    .swatch {
      width: 20px;
      height: 20px;
      border-radius: 6px;
      border: 1px solid rgba(255,255,255,0.18);
    }
    textarea {
      width: 100%;
      min-height: 130px;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      font-family: "JetBrains Mono", "Cascadia Code", Consolas, monospace;
      font-size: 12px;
    }
    input[type="text"] {
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 7px 10px;
      font-size: 13px;
    }
    .log {
      font-family: "JetBrains Mono", Consolas, monospace;
      font-size: 12px;
      color: var(--muted);
      white-space: pre-wrap;
      margin-top: 8px;
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>多棱镜外观设置</h1>
      <div class="subtitle">跨宿主原生光学外观与动效控制面板</div>
    </div>
    <div id="statusBadges" class="controls">
      <span class="badge">加载中...</span>
    </div>
  </header>

  <main>
    <section>
      <h2>外观控制</h2>
      <div class="controls">
        <label>背景动效:
          <select id="backdropSelect">
            <option value="gemini">双子座</option>
            <option value="aurora">极光</option>
            <option value="starfield">星轨</option>
            <option value="waves">光波</option>
            <option value="off">关闭</option>
          </select>
        </label>
        <label>壁纸素材:
          <select id="packSelect">
            <option value="builtin">内置星空 / 雨林</option>
            <option value="gemini">双子少女</option>
            <option value="deepseek">深海弓手</option>
            <option value="claude">月下持剑</option>
            <option value="codex">星空塔罗</option>
          </select>
        </label>
        <label>背景壁纸:
          <select id="wallpaperSelect">
            <option value="off">关闭</option>
            <option value="image">静图</option>
            <option value="video">动态视频</option>
            <option value="custom">本地文件</option>
          </select>
        </label>
        <label><input type="checkbox" id="bootToggle" /> 开屏动画</label>
        <button id="replayBootBtn">重播</button>
        <label>界面语言:
          <select id="localeSelect">
            <option value="zh-CN">中文</option>
            <option value="en">English</option>
          </select>
        </label>
        <label><input type="checkbox" id="safeModeToggle" /> 安全模式</label>
        <button id="verifyBtn">状态检测</button>
        <button id="rollbackBtn">回滚快照</button>
      </div>
      <div id="actionLog" class="log"></div>
    </section>

    <section>
      <h2>主题配色</h2>
      <div id="themeGrid" class="grid"></div>
    </section>

    <section>
      <h2>导入 VS Code 主题 (JSON / JSONC)</h2>
      <div class="controls" style="margin-bottom:10px;">
        <input type="text" id="importId" placeholder="可选主题 ID（如 nord）" />
        <input type="file" id="importFile" accept=".json,.jsonc" />
        <label><input type="checkbox" id="autoFixCheck" checked /> 自动修复对比度</label>
        <button id="importBtn" class="primary">导入并保存</button>
      </div>
      <textarea id="importJson" placeholder="在此粘贴 VS Code 主题 JSON/JSONC 内容..."></textarea>
      <div id="importLog" class="log"></div>
    </section>
  </main>

  <script>
    const $ = (id) => document.getElementById(id);

    async function api(path, body) {
      const opts = body === undefined ? {} : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      };
      const res = await fetch(path, opts);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      return data;
    }

    async function refresh() {
      const [health, state, themesRes] = await Promise.all([
        api('/api/health'),
        api('/api/state'),
        api('/api/themes'),
      ]);

      $('backdropSelect').value = state.config.backdropMode || 'gemini';
      $('packSelect').value = state.config.wallpaperPack || 'builtin';
      $('wallpaperSelect').value = state.config.wallpaperMode || 'off';
      $('bootToggle').checked = Boolean(state.config.bootEnabled);
      $('localeSelect').value = state.config.locale === 'en' ? 'en' : 'zh-CN';
      $('safeModeToggle').checked = Boolean(state.config.safeMode);

      $('statusBadges').innerHTML = [
        '<span class="badge ok">当前主题: ' + state.config.activeTheme + '</span>',
        '<span class="badge">背景动效: ' + (state.config.backdropMode || 'gemini') + '</span>',
        '<span class="badge">壁纸素材: ' + (state.config.wallpaperPack || 'builtin') + '</span>',
        '<span class="badge">背景壁纸: ' + (state.config.wallpaperMode || 'off') + '</span>',
        '<span class="badge">开屏动画: ' + (state.config.bootEnabled ? '开启' : '关闭') + '</span>',
        '<span class="badge">语言: ' + (state.config.locale === 'en' ? 'English' : '中文') + '</span>',
        '<span class="badge">快照: ' + state.snapshots.length + '</span>',
      ].join('');

      const grid = $('themeGrid');
      grid.innerHTML = '';
      for (const item of themesRes.themes) {
        const t = item.theme;
        const active = t.id === state.config.activeTheme;
        const card = document.createElement('div');
        card.className = 'card' + (active ? ' active' : '');
        const p = t.palette;
        card.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
            '<strong>' + t.name + '</strong>' +
            '<span class="badge">' + (t.appearance === 'dark' ? '深色' : '浅色') + '</span>' +
          '</div>' +
          '<div class="swatches">' +
            '<span class="swatch" style="background:' + p.surface.base + '"></span>' +
            '<span class="swatch" style="background:' + p.surface.panel + '"></span>' +
            '<span class="swatch" style="background:' + p.text.primary + '"></span>' +
            '<span class="swatch" style="background:' + p.accent.primary + '"></span>' +
          '</div>' +
          '<div class="subtitle">' + t.id + ' &middot; WCAG ' + (item.wcag.ok ? 'AA 通过' : '警告') + '</div>';

        const btn = document.createElement('button');
        btn.className = active ? 'primary' : '';
        btn.textContent = active ? '重新应用' : '启用主题';
        btn.onclick = async () => {
          try {
            const r = await api('/api/theme/use', { themeId: t.id, safeMode: $('safeModeToggle').checked });
            $('actionLog').textContent = JSON.stringify(r, null, 2);
            await refresh();
          } catch (e) {
            $('actionLog').textContent = '错误: ' + e.message;
          }
        };
        card.appendChild(btn);
        grid.appendChild(card);
      }
    }

    $('backdropSelect').onchange = async () => {
      try {
        const r = await api('/api/theme/backdrop', { mode: $('backdropSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = '错误: ' + e.message;
      }
    };

    $('packSelect').onchange = async () => {
      try {
        const r = await api('/api/theme/wallpaper', { pack: $('packSelect').value, mode: $('wallpaperSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = 'Error: ' + e.message;
      }
    };

    $('wallpaperSelect').onchange = async () => {
      try {
        const r = await api('/api/theme/wallpaper', { mode: $('wallpaperSelect').value, pack: $('packSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = 'Error: ' + e.message;
      }
    };

    $('bootToggle').onchange = async () => {
      try {
        const r = await api('/api/theme/boot', { enabled: $('bootToggle').checked, pack: $('packSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = 'Error: ' + e.message;
      }
    };

    $('replayBootBtn').onclick = async () => {
      try {
        const r = await api('/api/theme/boot', { replay: true, pack: $('packSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
      } catch (e) {
        $('actionLog').textContent = '错误: ' + e.message;
      }
    };

    $('localeSelect').onchange = async () => {
      try {
        const r = await api('/api/theme/locale', { locale: $('localeSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = '错误: ' + e.message;
      }
    };

    $('verifyBtn').onclick = async () => {
      try {
        const r = await api('/api/verify', { safeMode: $('safeModeToggle').checked });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
      } catch (e) {
        $('actionLog').textContent = 'Error: ' + e.message;
      }
    };

    $('rollbackBtn').onclick = async () => {
      try {
        const r = await api('/api/rollback', {});
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = 'Error: ' + e.message;
      }
    };

    $('importFile').onchange = (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { $('importJson').value = String(reader.result || ''); };
      reader.readAsText(file);
    };

    $('importBtn').onclick = async () => {
      try {
        const r = await api('/api/theme/import-vscode', {
          content: $('importJson').value,
          id: $('importId').value.trim() || undefined,
          autoFixContrast: $('autoFixCheck').checked,
          save: true,
        });
        $('importLog').textContent = 'Imported ' + r.theme.id + ' (adjustments: ' + r.adjustments.length + ')';
        await refresh();
      } catch (e) {
        $('importLog').textContent = 'Error: ' + e.message;
      }
    };

    refresh().catch((e) => { $('actionLog').textContent = 'Init error: ' + e.message; });
  </script>
</body>
</html>
`;
}
