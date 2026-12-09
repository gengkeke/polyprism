/**
 * Optical prism glass, micro-grain, chromatic rim lighting, and ambient caustic CSS generator.
 * @module core/optical
 */

export const OPTICAL_MODES = Object.freeze(['prism', 'solid']);

const MICRO_GRAIN_SVG_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160' viewBox='0 0 160 160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.9'/%3E%3C/svg%3E\")";

/**
 * Normalize an optical material mode, defaulting to `'prism'`.
 * @param {string | undefined | null} mode
 * @returns {'prism' | 'solid'}
 */
export function normalizeOpticalMode(mode) {
  if (mode === 'prism' || mode === 'solid') return mode;
  return 'prism';
}

/**
 * Resolve optical mode from user config.
 * @param {{ opticalMode?: string }} [config]
 * @returns {'prism' | 'solid'}
 */
export function resolveConfigOpticalMode(config = {}) {
  return normalizeOpticalMode(config.opticalMode);
}

/**
 * Derive fallback optical CSS variables when a theme omits the optional `optical` branch
 * (for example, themes imported from VS Code).
 * @param {import('./types.mjs').ThemeSpec & { optical?: Record<string, string> }} theme
 * @returns {Record<string, string>}
 */
export function resolveOpticalTokens(theme) {
  const isLight = theme?.appearance === 'light';
  const accent = theme?.palette?.accent?.primary ?? (isLight ? '#2563EB' : '#38BDF8');
  const defaults = isLight
    ? {
        glassBg: 'rgba(247, 250, 254, 0.74)',
        glassBgStrong: 'rgba(255, 255, 255, 0.88)',
        sheetBg: 'rgba(255, 255, 255, 0.56)',
        glassBlur: '20px',
        glassSaturate: '185%',
        specularEdge: 'rgba(255, 255, 255, 0.88)',
        specularEdgeStrong: 'rgba(255, 255, 255, 0.96)',
        grainOpacity: '0.024',
        ambientGlow: `radial-gradient(960px circle at 16% -10%, color-mix(in srgb, ${accent} 11%, transparent), transparent 56%)`,
        prismRim: `linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, color-mix(in srgb, ${accent} 24%, transparent) 42%, rgba(148, 163, 184, 0.22) 100%)`,
        prismRimFocus: `linear-gradient(125deg, color-mix(in srgb, ${accent} 78%, transparent) 0%, rgba(99, 102, 241, 0.68) 100%)`,
        prismGradient: `linear-gradient(125deg, color-mix(in srgb, ${accent} 34%, transparent), rgba(99, 102, 241, 0.24))`,
        shadowCard: '0 10px 28px -10px rgba(15, 23, 42, 0.13), 0 2px 6px rgba(15, 23, 42, 0.06)',
        shadowFloat: '0 24px 54px -16px rgba(15, 23, 42, 0.20), 0 6px 14px rgba(15, 23, 42, 0.08)',
      }
    : {
        glassBg: 'rgba(11, 15, 25, 0.70)',
        glassBgStrong: 'rgba(13, 18, 30, 0.84)',
        sheetBg: 'rgba(8, 11, 19, 0.62)',
        glassBlur: '22px',
        glassSaturate: '185%',
        specularEdge: 'rgba(255, 255, 255, 0.13)',
        specularEdgeStrong: 'rgba(224, 242, 254, 0.24)',
        grainOpacity: '0.035',
        ambientGlow: `radial-gradient(960px circle at 16% -12%, color-mix(in srgb, ${accent} 15%, transparent), transparent 55%), radial-gradient(760px circle at 88% -8%, rgba(129, 140, 248, 0.12), transparent 52%)`,
        prismRim: `linear-gradient(135deg, rgba(255, 255, 255, 0.24) 0%, color-mix(in srgb, ${accent} 24%, transparent) 40%, rgba(255, 255, 255, 0.06) 75%, rgba(129, 140, 248, 0.18) 100%)`,
        prismRimFocus: `linear-gradient(125deg, color-mix(in srgb, ${accent} 85%, transparent) 0%, rgba(129, 140, 248, 0.74) 50%, rgba(45, 212, 191, 0.72) 100%)`,
        prismGradient: `linear-gradient(125deg, color-mix(in srgb, ${accent} 42%, transparent), rgba(129, 140, 248, 0.30))`,
        shadowCard: '0 10px 28px -10px rgba(1, 4, 12, 0.78), 0 2px 6px rgba(1, 4, 12, 0.55)',
        shadowFloat: '0 24px 60px -16px rgba(1, 4, 12, 0.90), 0 6px 16px rgba(1, 4, 12, 0.65)',
      };

  return {
    ...defaults,
    ...(theme?.optical && typeof theme.optical === 'object' ? theme.optical : {}),
  };
}

/**
 * Generate optical material CSS rules for Antigravity surfaces.
 * @param {import('./types.mjs').ThemeSpec & { optical?: Record<string, string> }} theme
 * @param {'prism' | 'solid'} [mode]
 * @returns {string}
 */
export function buildOpticalCss(theme, mode = 'prism') {
  const normalized = normalizeOpticalMode(mode);
  if (normalized === 'solid') {
    return '/* Polyprism optical: solid */';
  }

  const opt = resolveOpticalTokens(theme);

  return `/* Polyprism optical: prism */
:root {
  --polyprism-optical-glass-bg: ${opt.glassBg};
  --polyprism-optical-glass-bg-strong: ${opt.glassBgStrong};
  --polyprism-optical-sheet-bg: ${opt.sheetBg};
  --polyprism-optical-glass-blur: ${opt.glassBlur};
  --polyprism-optical-glass-saturate: ${opt.glassSaturate};
  --polyprism-optical-specular-edge: ${opt.specularEdge};
  --polyprism-optical-specular-edge-strong: ${opt.specularEdgeStrong};
  --polyprism-optical-grain-opacity: ${opt.grainOpacity};
  --polyprism-optical-ambient-glow: ${opt.ambientGlow};
  --polyprism-optical-prism-rim: ${opt.prismRim};
  --polyprism-optical-prism-rim-focus: ${opt.prismRimFocus};
  --polyprism-optical-prism-gradient: ${opt.prismGradient};
  --polyprism-optical-shadow-card: ${opt.shadowCard};
  --polyprism-optical-shadow-float: ${opt.shadowFloat};
}

/* Layer 0: Abyssal void canvas, multi-point prism caustic aura & procedural SVG micro-grain */
.agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.agy-inset-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  --shell-canvas: var(--polyprism-palette-surface-base) !important;
  background-color: var(--polyprism-palette-surface-base) !important;
  background-image: var(--polyprism-optical-ambient-glow) !important;
  background-repeat: no-repeat !important;
}

.agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui])::before {
  content: "";
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 1;
  background-image: ${MICRO_GRAIN_SVG_URI};
  background-repeat: repeat;
  background-size: 160px 160px;
  opacity: var(--polyprism-optical-grain-opacity);
  mix-blend-mode: overlay;
}

/* Layer 1: True frosted glass left sidebar column (not full-screen wrapper) */
[data-testid="sidebar-split"] > :first-child:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-glass-bg) !important;
  backdrop-filter: blur(var(--polyprism-optical-glass-blur)) saturate(var(--polyprism-optical-glass-saturate)) !important;
  -webkit-backdrop-filter: blur(var(--polyprism-optical-glass-blur)) saturate(var(--polyprism-optical-glass-saturate)) !important;
  border-right: 1px solid var(--polyprism-palette-border-subtle) !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-testid="conversation-row-sidebar"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.agy-sidebar-row:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: var(--polyprism-geometry-radius-sm);
  transition: background-color 140ms ease, box-shadow 180ms ease;
}

[data-testid="conversation-row-sidebar"]:hover,
.agy-sidebar-row:hover {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 12%, transparent) !important;
  box-shadow:
    inset 2px 0 0 var(--polyprism-palette-accent-primary),
    inset 0 -1px 0 color-mix(in srgb, var(--polyprism-palette-accent-primary) 38%, transparent),
    inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-testid="conversation-row-sidebar"][aria-selected="true"],
[data-testid="conversation-row-sidebar"][data-active="true"] {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 16%, transparent) !important;
  box-shadow:
    inset 3px 0 0 var(--polyprism-palette-accent-primary),
    inset 0 -1px 0 color-mix(in srgb, var(--polyprism-palette-accent-primary) 54%, transparent),
    0 4px 18px -8px color-mix(in srgb, var(--polyprism-palette-accent-primary) 48%, transparent) !important;
}

/* Layer 2: Elevated translucent conversation sheet, sculpted well bevel & top titlebar chrome */
.agy-sheet:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-sheet-bg) !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-main-content-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: var(--polyprism-geometry-radius-lg) !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge),
    inset 0 2px 8px -4px rgba(0, 0, 0, 0.22) !important;
}

[data-testid="pane-titlebar-toolbar"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-glass-bg) !important;
  backdrop-filter: blur(18px) saturate(var(--polyprism-optical-glass-saturate)) !important;
  -webkit-backdrop-filter: blur(18px) saturate(var(--polyprism-optical-glass-saturate)) !important;
  border-bottom: 1px solid var(--polyprism-palette-border-subtle);
}

/* Layer 3: Frosted glass composer frame (top tray keeps legible glass bg on focus; flush 1px perimeter glow handled by beam-runtime) */
.surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background: var(--polyprism-optical-glass-bg) !important;
  backdrop-filter: blur(var(--polyprism-optical-glass-blur)) saturate(var(--polyprism-optical-glass-saturate)) !important;
  -webkit-backdrop-filter: blur(var(--polyprism-optical-glass-blur)) saturate(var(--polyprism-optical-glass-saturate)) !important;
  border: 1px solid var(--polyprism-palette-border-default) !important;
  padding: 0 !important;
  box-shadow: var(--polyprism-optical-shadow-float) !important;
  overflow: visible !important;
}

.surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui]):focus-within {
  background: var(--polyprism-optical-glass-bg) !important;
  border-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 48%, transparent) !important;
  box-shadow:
    0 0 20px -10px color-mix(in srgb, var(--polyprism-palette-accent-primary) 28%, transparent),
    var(--polyprism-optical-shadow-float) !important;
}

.surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui]) :is(button[data-testid="send-button"], .agy-send-button):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-palette-accent-primary) !important;
  color: var(--polyprism-palette-accent-foreground) !important;
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.25),
    0 4px 16px -4px color-mix(in srgb, var(--polyprism-palette-accent-primary) 55%, transparent) !important;
}

.surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui]) :is(button[data-testid="send-button"], .agy-send-button):not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  background-color: var(--polyprism-palette-accent-hover) !important;
}

.surface-composer-card:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="agent-input-box"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) .surface-composer-card {
  background-color: var(--polyprism-optical-glass-bg-strong) !important;
  backdrop-filter: blur(var(--polyprism-optical-glass-blur)) saturate(var(--polyprism-optical-glass-saturate)) !important;
  -webkit-backdrop-filter: blur(var(--polyprism-optical-glass-blur)) saturate(var(--polyprism-optical-glass-saturate)) !important;
  border: none !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge-strong) !important;
}

/* Layer 4: Refractive user bubbles, tool cards, code wells & frosted modals */
.agy-user-bubble-frame:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background: var(--polyprism-optical-prism-rim) !important;
  padding: 1px !important;
  box-shadow: var(--polyprism-optical-shadow-card) !important;
}

.agy-user-bubble:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-glass-bg-strong) !important;
  backdrop-filter: blur(14px) saturate(var(--polyprism-optical-glass-saturate)) !important;
  -webkit-backdrop-filter: blur(14px) saturate(var(--polyprism-optical-glass-saturate)) !important;
  border: none !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-testid="changed-files-card"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="tool-group-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="artifact-view"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-glass-bg) !important;
  backdrop-filter: blur(14px) saturate(var(--polyprism-optical-glass-saturate)) !important;
  -webkit-backdrop-filter: blur(14px) saturate(var(--polyprism-optical-glass-saturate)) !important;
  border: 1px solid var(--polyprism-palette-border-subtle) !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge),
    var(--polyprism-optical-shadow-card) !important;
}

[data-testid="thinking-collapsible-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="worked-for-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: var(--polyprism-geometry-radius-sm);
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge);
}

pre:not([data-ag-plugin-ui] pre):not([data-polyprism-ui] pre) {
  background-color: var(--polyprism-palette-code-background) !important;
  border: 1px solid var(--polyprism-palette-border-subtle) !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge),
    0 10px 26px -12px rgba(0, 0, 0, 0.45) !important;
}

[data-base-ui-portal] [role="dialog"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-base-ui-portal] [role="listbox"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[role="menu"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.settings-modal-container:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-glass-bg-strong) !important;
  backdrop-filter: blur(24px) saturate(190%) !important;
  -webkit-backdrop-filter: blur(24px) saturate(190%) !important;
  border: 1px solid var(--polyprism-palette-border-default) !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge-strong),
    var(--polyprism-optical-shadow-float) !important;
}

.agy-shortcut-keycap:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="model-selector-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="permissions-selector-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
  border: 1px solid var(--polyprism-palette-border-subtle) !important;
}

.agy-button:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge);
}
`;
}
