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
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Polyprism Studio</title>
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
      <h1>Polyprism Theme Studio</h1>
      <div class="subtitle">One prism, every harness &mdash; Localhost Sidecar Control Plane</div>
    </div>
    <div id="statusBadges" class="controls">
      <span class="badge">Loading...</span>
    </div>
  </header>

  <main>
    <section>
      <h2>Runtime Controls</h2>
      <div class="controls">
        <label>Motion:
          <select id="motionSelect">
            <option value="off">off</option>
            <option value="subtle">subtle</option>
            <option value="expressive">expressive</option>
          </select>
        </label>
        <label><input type="checkbox" id="safeModeToggle" /> Safe Mode</label>
        <button id="verifyBtn">Run Verify</button>
        <button id="rollbackBtn">Rollback Latest Snapshot</button>
      </div>
      <div id="actionLog" class="log"></div>
    </section>

    <section>
      <h2>Themes</h2>
      <div id="themeGrid" class="grid"></div>
    </section>

    <section>
      <h2>Import VS Code Theme (JSON / JSONC)</h2>
      <div class="controls" style="margin-bottom:10px;">
        <input type="text" id="importId" placeholder="Optional theme id (e.g. nord)" />
        <input type="file" id="importFile" accept=".json,.jsonc" />
        <label><input type="checkbox" id="autoFixCheck" checked /> WCAG AA Auto-Fix</label>
        <button id="importBtn" class="primary">Import &amp; Save</button>
      </div>
      <textarea id="importJson" placeholder="Paste VS Code theme JSON/JSONC here..."></textarea>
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

      $('motionSelect').value = state.config.motionLevel || 'subtle';
      $('safeModeToggle').checked = Boolean(state.config.safeMode);

      $('statusBadges').innerHTML = [
        '<span class="badge ok">Active: ' + state.config.activeTheme + '</span>',
        '<span class="badge">Motion: ' + (state.config.motionLevel || 'subtle') + '</span>',
        '<span class="badge">Watcher: ' + (health.watcherActive ? 'on' : 'off') + '</span>',
        '<span class="badge">Snapshots: ' + state.snapshots.length + '</span>',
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
            '<span class="badge">' + t.appearance + '</span>' +
          '</div>' +
          '<div class="swatches">' +
            '<span class="swatch" style="background:' + p.surface.base + '"></span>' +
            '<span class="swatch" style="background:' + p.surface.panel + '"></span>' +
            '<span class="swatch" style="background:' + p.text.primary + '"></span>' +
            '<span class="swatch" style="background:' + p.accent.primary + '"></span>' +
          '</div>' +
          '<div class="subtitle">' + t.id + ' (' + item.source + ') &middot; WCAG ' + (item.wcag.ok ? 'AA PASS' : 'WARN') + '</div>';

        const btn = document.createElement('button');
        btn.className = active ? 'primary' : '';
        btn.textContent = active ? 'Re-Apply' : 'Use Theme';
        btn.onclick = async () => {
          try {
            const r = await api('/api/theme/use', { themeId: t.id, safeMode: $('safeModeToggle').checked });
            $('actionLog').textContent = JSON.stringify(r, null, 2);
            await refresh();
          } catch (e) {
            $('actionLog').textContent = 'Error: ' + e.message;
          }
        };
        card.appendChild(btn);
        grid.appendChild(card);
      }
    }

    $('motionSelect').onchange = async () => {
      try {
        const r = await api('/api/theme/motion', { level: $('motionSelect').value });
        $('actionLog').textContent = JSON.stringify(r, null, 2);
        await refresh();
      } catch (e) {
        $('actionLog').textContent = 'Error: ' + e.message;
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
