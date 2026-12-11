/**
 * Refined New Conversation Home Studio mounted strictly on Antigravity's empty home view (`.agy-home`).
 * Uses pure DOM + SVG APIs (0 innerHTML), never auto-sends prompts, and cleanly unmounts when
 * entering any conversation or toggling off.
 * @module core/home-runtime
 */

/**
 * Build an idempotent browser script enhancing Antigravity's New Conversation home screen.
 * @param {{
 *   enabled?: boolean,
 *   themeName?: string,
 *   backdropMode?: string,
 *   wallpaperMode?: string
 * }} [options]
 * @returns {string}
 */
export function buildHomeRuntimeScript({
  enabled = true,
  themeName = '星穹 · Nebula',
  backdropMode = 'gemini',
  wallpaperMode = 'off',
} = {}) {
  const payload = JSON.stringify({
    enabled: Boolean(enabled),
    themeName: String(themeName || '星穹 · Nebula'),
    backdropMode: String(backdropMode || 'gemini'),
    wallpaperMode: String(wallpaperMode || 'off'),
  });

  return `(() => {
  const initCfg = ${payload};
  if (typeof document === 'undefined' || !document.documentElement) return;

  const HOME_STYLE_ID = 'polyprism-home-styles';
  const HOME_ATTR = 'data-polyprism-home';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const markUi = (el) => {
    el.setAttribute(HOME_ATTR, 'true');
    el.setAttribute('data-polyprism-ui', 'true');
    el.setAttribute('data-ag-plugin-ui', 'true');
    return el;
  };

  if (window.__POLYPRISM_HOME_OBSERVER__) {
    try { window.__POLYPRISM_HOME_OBSERVER__.disconnect(); } catch {}
    window.__POLYPRISM_HOME_OBSERVER__ = null;
  }

  const prev = window.__POLYPRISM_HOME__;
  if (prev && typeof prev.dispose === 'function') {
    try { prev.dispose(); } catch {}
  }

  const state = {
    enabled: initCfg.enabled,
    themeName: initCfg.themeName,
    backdropMode: initCfg.backdropMode,
    wallpaperMode: initCfg.wallpaperMode,
    clockTimer: null,
    scanQueued: false,
  };

  const STARTER_CARDS = [
    {
      icon: '✦',
      title: '架构梳理 · Architecture',
      desc: '理清模块边界、关键数据流与依赖图',
      prompt: '请帮我梳理当前项目的核心模块结构、关键数据流与潜在耦合点。',
    },
    {
      icon: '◈',
      title: '代码审查 · Code Review',
      desc: '检查近期改动的边界条件与稳定性',
      prompt: '请对当前工作区的近期改动做一次严谨的 Code Review，重点关注边界条件与可维护性。',
    },
    {
      icon: '⚡',
      title: '故障排障 · Debug Trace',
      desc: '还原复现链路，定位最小精确修复',
      prompt: '请帮我定位这个问题背后的根因，先分析复现路径与关键状态再给出最小修复方案。',
    },
    {
      icon: '❖',
      title: '视觉精修 · UI Polish',
      desc: '打磨色彩对比、层次透光与交互微细节',
      prompt: '请审视当前页面的视觉层次、对比度与交互微细节，并给出高质感改进建议。',
    },
  ];

  const HOME_CSS = \`
    @keyframes pp-home-float {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-4px); }
    }
    .pp-home-hero {
      width: min(720px, calc(100% - 32px));
      margin: 0 auto 18px;
      padding: 16px 20px;
      border-radius: var(--polyprism-geometry-radius-lg, 14px);
      background: var(--polyprism-optical-glass-bg, rgba(13, 12, 29, 0.56));
      backdrop-filter: blur(18px) saturate(165%);
      -webkit-backdrop-filter: blur(18px) saturate(165%);
      border: 1px solid var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.22));
      box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge, rgba(255, 255, 255, 0.14)), var(--polyprism-optical-shadow-card, none);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      font-family: var(--polyprism-typography-sans, system-ui, sans-serif);
    }
    .pp-home-hero-left {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .pp-home-emblem {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: color-mix(in srgb, var(--polyprism-palette-accent-primary, #9D7BFF) 18%, transparent);
      border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary, #9D7BFF) 40%, transparent);
      color: var(--polyprism-palette-accent-primary, #9D7BFF);
      flex-shrink: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
      .pp-home-emblem svg {
        animation: pp-home-float 4.8s ease-in-out infinite;
      }
    }
    .pp-home-greet {
      font-size: 16px;
      font-weight: 600;
      color: var(--polyprism-palette-text-primary, inherit);
      letter-spacing: -0.01em;
    }
    .pp-home-sub {
      font-size: 12px;
      color: var(--polyprism-palette-text-muted, inherit);
      margin-top: 2px;
    }
    .pp-home-hero-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
    }
    .pp-home-clock {
      font-size: 14px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--polyprism-palette-text-primary, inherit);
    }
    .pp-home-meta-pill {
      font-size: 11px;
      padding: 2px 9px;
      border-radius: 999px;
      border: 1px solid var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.24));
      background: color-mix(in srgb, var(--polyprism-palette-accent-primary, #9D7BFF) 12%, transparent);
      color: var(--polyprism-palette-text-secondary, inherit);
    }
    .pp-home-deck {
      width: min(720px, calc(100% - 32px));
      margin: 16px auto 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-family: var(--polyprism-typography-sans, system-ui, sans-serif);
    }
    .pp-home-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(156px, 1fr));
      gap: 10px;
    }
    .pp-home-card {
      text-align: left;
      padding: 11px 13px;
      border-radius: var(--polyprism-geometry-radius-md, 10px);
      background: var(--polyprism-optical-glass-bg, rgba(13, 12, 29, 0.56));
      backdrop-filter: blur(16px) saturate(160%);
      -webkit-backdrop-filter: blur(16px) saturate(160%);
      border: 1px solid var(--polyprism-palette-border-subtle, rgba(148, 163, 184, 0.22));
      box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge, rgba(255, 255, 255, 0.12));
      color: var(--polyprism-palette-text-primary, inherit);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 4px;
      transition: transform 150ms ease, border-color 150ms ease, background 150ms ease;
    }
    .pp-home-card:hover {
      transform: translateY(-2px);
      border-color: var(--polyprism-palette-accent-primary, #9D7BFF);
      background: color-mix(in srgb, var(--polyprism-palette-accent-primary, #9D7BFF) 14%, var(--polyprism-optical-glass-bg, transparent));
    }
    .pp-home-card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 600;
    }
    .pp-home-card-icon {
      color: var(--polyprism-palette-accent-primary, #9D7BFF);
    }
    .pp-home-card-desc {
      font-size: 11px;
      line-height: 1.4;
      color: var(--polyprism-palette-text-muted, inherit);
    }
    .pp-home-hint {
      text-align: center;
      font-size: 11px;
      opacity: 0.72;
      color: var(--polyprism-palette-text-muted, inherit);
    }
  \`;

  const clearTimers = () => {
    if (state.clockTimer) {
      clearInterval(state.clockTimer);
      state.clockTimer = null;
    }
  };

  const removeHomeDom = () => {
    clearTimers();
    for (const node of Array.from(document.querySelectorAll('[' + HOME_ATTR + '="true"]'))) {
      node.remove();
    }
    const styleEl = document.getElementById ? document.getElementById(HOME_STYLE_ID) : null;
    if (styleEl) styleEl.remove();
  };

  const ensureStyles = () => {
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let el = document.getElementById ? document.getElementById(HOME_STYLE_ID) : null;
    if (!el) {
      el = markUi(document.createElement('style'));
      el.id = HOME_STYLE_ID;
      parent.appendChild(el);
    }
    if (el.textContent !== HOME_CSS) el.textContent = HOME_CSS;
  };

  const getTimeGreeting = (date) => {
    const h = date.getHours();
    if (h < 6) return { zh: '夜深了', en: 'Quiet Midnight · Ready when you are' };
    if (h < 11) return { zh: '清晨好', en: 'Good Morning · Build with clarity' };
    if (h < 14) return { zh: '午间好', en: 'Good Midday · Keep momentum flowing' };
    if (h < 18) return { zh: '下午好', en: 'Good Afternoon · Deep focus studio' };
    return { zh: '晚上好', en: 'Good Evening · Craft in calm focus' };
  };

  const formatClock = (date) => {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  };

  const insertStarterPrompt = (text) => {
    const scope = document.querySelector('.agy-home, [data-testid="home-screen"], [data-testid="home-view"], [data-testid="welcome-screen"]') || document;
    const editor =
      scope.querySelector('[data-lexical-editor="true"]') ||
      scope.querySelector('[contenteditable="true"]') ||
      scope.querySelector('textarea') ||
      document.querySelector('.surface-composer [data-lexical-editor="true"], .surface-composer [contenteditable="true"], .surface-composer textarea');
    if (!editor) return false;

    if (typeof editor.focus === 'function') editor.focus();

    let usedExec = false;
    try {
      if (typeof document.execCommand === 'function') {
        document.execCommand('selectAll', false);
        usedExec = Boolean(document.execCommand('insertText', false, text));
      }
    } catch {
      usedExec = false;
    }

    if (!usedExec) {
      if ('value' in editor && editor.tagName === 'TEXTAREA') {
        editor.value = text;
      } else {
        editor.textContent = text;
      }
      if (typeof editor.dispatchEvent === 'function' && typeof Event === 'function') {
        editor.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    return true;
  };

  const createGeminiEmblem = () => {
    const wrap = document.createElement('div');
    wrap.className = 'pp-home-emblem';
    if (typeof document.createElementNS === 'function') {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', '22');
      svg.setAttribute('height', '22');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M12 2 C12.8 8.2, 15.8 11.2, 22 12 C15.8 12.8, 12.8 15.8, 12 22 C11.2 15.8, 8.2 12.8, 2 12 C8.2 11.2, 11.2 8.2, 12 2 Z');
      svg.appendChild(path);
      wrap.appendChild(svg);
    } else {
      wrap.textContent = '✦';
    }
    return wrap;
  };

  const updateHeroTexts = () => {
    const now = new Date();
    const g = getTimeGreeting(now);
    const greetEl = document.querySelector('[data-pp-home-greet="true"]');
    const subEl = document.querySelector('[data-pp-home-sub="true"]');
    const clockEl = document.querySelector('[data-pp-home-clock="true"]');
    const metaEl = document.querySelector('[data-pp-home-meta="true"]');
    if (greetEl) greetEl.textContent = g.zh + ' · Polyprism Studio';
    if (subEl) subEl.textContent = g.en;
    if (clockEl) clockEl.textContent = formatClock(now);
    if (metaEl) metaEl.textContent = state.themeName + ' · ' + state.backdropMode + ' · wp:' + state.wallpaperMode;
  };

  const hasActiveConversation = () => {
    return Boolean(
      document.querySelector('[data-testid="conversation-navigator-turn"], .agy-user-bubble:not([data-polyprism-ui]), [data-testid="agent-response"]:not([data-polyprism-ui])')
    );
  };

  const findHomeRoot = () => {
    return document.querySelector(
      '.agy-home:not([data-polyprism-ui]), [data-testid="home-screen"]:not([data-polyprism-ui]), [data-testid="home-view"]:not([data-polyprism-ui]), [data-testid="welcome-screen"]:not([data-polyprism-ui])'
    );
  };

  const buildHeroNode = () => {
    const hero = markUi(document.createElement('div'));
    hero.className = 'pp-home-hero';
    hero.setAttribute('data-polyprism-home-hero', 'true');

    const left = document.createElement('div');
    left.className = 'pp-home-hero-left';
    left.appendChild(createGeminiEmblem());

    const titles = document.createElement('div');
    const greet = document.createElement('div');
    greet.className = 'pp-home-greet';
    greet.setAttribute('data-pp-home-greet', 'true');
    const sub = document.createElement('div');
    sub.className = 'pp-home-sub';
    sub.setAttribute('data-pp-home-sub', 'true');
    titles.appendChild(greet);
    titles.appendChild(sub);
    left.appendChild(titles);

    const right = document.createElement('div');
    right.className = 'pp-home-hero-right';
    const clock = document.createElement('div');
    clock.className = 'pp-home-clock';
    clock.setAttribute('data-pp-home-clock', 'true');
    const meta = document.createElement('span');
    meta.className = 'pp-home-meta-pill';
    meta.setAttribute('data-pp-home-meta', 'true');
    right.appendChild(clock);
    right.appendChild(meta);

    hero.appendChild(left);
    hero.appendChild(right);
    return hero;
  };

  const buildDeckNode = () => {
    const deck = markUi(document.createElement('div'));
    deck.className = 'pp-home-deck';
    deck.setAttribute('data-polyprism-home-deck', 'true');

    const grid = document.createElement('div');
    grid.className = 'pp-home-grid';

    for (const item of STARTER_CARDS) {
      const card = markUi(document.createElement('button'));
      card.type = 'button';
      card.className = 'pp-home-card';
      card.setAttribute('data-pp-starter-title', item.title);

      const top = document.createElement('div');
      top.className = 'pp-home-card-top';
      const ttl = document.createElement('span');
      ttl.textContent = item.title;
      const ic = document.createElement('span');
      ic.className = 'pp-home-card-icon';
      ic.textContent = item.icon;
      top.appendChild(ttl);
      top.appendChild(ic);

      const desc = document.createElement('div');
      desc.className = 'pp-home-card-desc';
      desc.textContent = item.desc;

      card.appendChild(top);
      card.appendChild(desc);

      card.onclick = (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (insertStarterPrompt(item.prompt)) {
          const orig = desc.textContent;
          desc.textContent = '已填入输入框 · Prompt inserted';
          setTimeout(() => {
            desc.textContent = orig;
          }, 1200);
        }
      };
      grid.appendChild(card);
    }

    const hint = document.createElement('div');
    hint.className = 'pp-home-hint';
    hint.textContent = '@ 引用文件 · / 斜杠命令 · Settings → Appearance 切换动态壁纸与光场';

    deck.appendChild(grid);
    deck.appendChild(hint);
    return deck;
  };

  const mountOrSyncHome = () => {
    if (!state.enabled || hasActiveConversation()) {
      removeHomeDom();
      return;
    }

    const homeRoot = findHomeRoot();
    if (!homeRoot) {
      removeHomeDom();
      return;
    }

    ensureStyles();

    const composerAnchor =
      homeRoot.querySelector('[data-testid="agent-input-box"]') ||
      homeRoot.querySelector('.surface-composer');
    const anchorContainer = composerAnchor && composerAnchor.parentNode ? composerAnchor.parentNode : homeRoot;

    if (!homeRoot.querySelector('[data-polyprism-home-hero="true"]')) {
      const hero = buildHeroNode();
      if (composerAnchor && composerAnchor.parentNode === anchorContainer && typeof anchorContainer.insertBefore === 'function') {
        anchorContainer.insertBefore(hero, composerAnchor);
      } else {
        homeRoot.appendChild(hero);
      }
    }

    if (!homeRoot.querySelector('[data-polyprism-home-deck="true"]')) {
      const deck = buildDeckNode();
      if (composerAnchor && composerAnchor.parentNode === anchorContainer && typeof anchorContainer.insertBefore === 'function') {
        anchorContainer.insertBefore(deck, composerAnchor.nextSibling);
      } else {
        homeRoot.appendChild(deck);
      }
    }

    updateHeroTexts();

    if (!state.clockTimer && typeof setInterval === 'function') {
      state.clockTimer = setInterval(() => {
        if (!document.hidden) updateHeroTexts();
      }, 30000);
    }
  };

  const scheduleSync = () => {
    if (state.scanQueued) return;
    state.scanQueued = true;
    const run = () => {
      state.scanQueued = false;
      mountOrSyncHome();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 16);
  };

  if (typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.target && m.target.closest && m.target.closest('[data-polyprism-ui="true"]')) continue;
        scheduleSync();
        break;
      }
    });
    const target = document.body || document.documentElement;
    if (target) obs.observe(target, { childList: true, subtree: true });
    window.__POLYPRISM_HOME_OBSERVER__ = obs;
  }

  const controller = {
    get state() {
      return {
        enabled: state.enabled,
        themeName: state.themeName,
        backdropMode: state.backdropMode,
        wallpaperMode: state.wallpaperMode,
        mounted: Boolean(document.querySelector('[data-polyprism-home="true"]')),
      };
    },
    setEnabled(nextEnabled) {
      state.enabled = Boolean(nextEnabled);
      mountOrSyncHome();
      return state.enabled;
    },
    updateMeta(next = {}) {
      if (typeof next.themeName === 'string' && next.themeName) state.themeName = next.themeName;
      if (typeof next.backdropMode === 'string' && next.backdropMode) state.backdropMode = next.backdropMode;
      if (typeof next.wallpaperMode === 'string' && next.wallpaperMode) state.wallpaperMode = next.wallpaperMode;
      updateHeroTexts();
    },
    dispose() {
      if (window.__POLYPRISM_HOME_OBSERVER__) {
        try { window.__POLYPRISM_HOME_OBSERVER__.disconnect(); } catch {}
        window.__POLYPRISM_HOME_OBSERVER__ = null;
      }
      removeHomeDom();
    },
  };

  window.__POLYPRISM_HOME__ = controller;
  window.__POLYPRISM_HOME_CLEANUP__ = () => {
    controller.dispose();
    delete window.__POLYPRISM_HOME__;
    return true;
  };

  mountOrSyncHome();
})();`;
}
