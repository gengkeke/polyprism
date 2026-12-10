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
 * (for example, custom user themes).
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

[data-testid="sidebar-split"] > :first-child [role="navigation"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="sidebar-split"] > :first-child .bg-sidebar:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="sidebar-split"] > :first-child [data-testid="project-header"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: transparent !important;
}

[data-testid="sidebar-split"] > :first-child .agy-sidebar-raised:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="sidebar-split"] > :first-child [data-testid="conversation-row-sidebar"].bg-background:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 44%, transparent) !important;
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

/* Layer 2: Elevated translucent conversation sheet & frameless content body */
.agy-sheet:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-sheet-bg) !important;
  box-shadow: none !important;
}

[data-main-content-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-side-panel-body="true"]:not([data-has-browser-hole="true"]):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  margin: 0 !important;
}

[data-testid="pane-titlebar-toolbar"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="window-controls-reserve"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="custom-window-controls"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[class*="bg-[var(--shell-canvas)]"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: transparent !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: none !important;
  box-shadow: none !important;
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
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 62%, transparent) !important;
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

[data-testid="tool-group-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 38%, transparent) !important;
  backdrop-filter: blur(12px) saturate(160%) !important;
  -webkit-backdrop-filter: blur(12px) saturate(160%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 72%, transparent) !important;
  border-radius: 10px !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
  transition: background-color 140ms ease, border-color 140ms ease !important;
}

[data-testid="tool-group-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 10%, color-mix(in srgb, var(--polyprism-palette-surface-elevated) 46%, transparent)) !important;
  border-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 34%, var(--polyprism-palette-border-subtle)) !important;
}

[data-testid="artifact-view"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 52%, transparent) !important;
  backdrop-filter: blur(18px) saturate(175%) !important;
  -webkit-backdrop-filter: blur(18px) saturate(175%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 20%, var(--polyprism-palette-border-subtle)) !important;
  border-radius: 12px !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge),
    var(--polyprism-optical-shadow-card) !important;
}

[data-testid*="approval"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid*="confirm-command"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="step-plan"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 62%, transparent) !important;
  backdrop-filter: blur(18px) saturate(180%) !important;
  -webkit-backdrop-filter: blur(18px) saturate(180%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 26%, var(--polyprism-palette-border-default)) !important;
  border-radius: 12px !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge-strong),
    var(--polyprism-optical-shadow-card) !important;
}

[data-testid="changed-files-card"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: transparent !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  border: none !important;
  box-shadow: none !important;
}

[data-testid="changed-files-card"] [data-testid="changed-files-card-review"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 24%, transparent) !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

[data-testid="conversation-view"] div.pointer-events-none.absolute.bottom-0:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="conversation-view"] div.pointer-events-none[style*="linear-gradient"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background: transparent !important;
  background-image: none !important;
}

[data-testid="thinking-collapsible-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="worked-for-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 28%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 65%, transparent) !important;
  border-radius: 9px !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
  transition: background-color 140ms ease, border-color 140ms ease !important;
}

[data-testid="thinking-collapsible-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover,
[data-testid="worked-for-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 10%, color-mix(in srgb, var(--polyprism-palette-surface-elevated) 36%, transparent)) !important;
  border-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 32%, var(--polyprism-palette-border-subtle)) !important;
}

[data-testid="conversation-view"] :not(pre) > code:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 13%, color-mix(in srgb, var(--polyprism-palette-surface-elevated) 48%, transparent)) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 26%, var(--polyprism-palette-border-subtle)) !important;
  border-radius: 6px !important;
  padding: 0.12em 0.42em !important;
  font-size: 0.9em;
}

[data-testid="conversation-view"] table:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 44%, transparent) !important;
  backdrop-filter: blur(12px) saturate(155%);
  -webkit-backdrop-filter: blur(12px) saturate(155%);
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 82%, transparent) !important;
  border-radius: 10px !important;
  border-collapse: separate !important;
  border-spacing: 0 !important;
  overflow: hidden;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge);
}

[data-testid="conversation-view"] th:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 12%, color-mix(in srgb, var(--polyprism-palette-surface-panel) 54%, transparent)) !important;
  border-bottom: 1px solid color-mix(in srgb, var(--polyprism-palette-border-default) 72%, transparent) !important;
}

[data-testid="conversation-view"] td:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-top: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 58%, transparent) !important;
}

[data-testid="conversation-view"] tbody tr:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover td {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 7%, transparent) !important;
}

[data-testid="conversation-view"] blockquote:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-left: 3px solid var(--polyprism-palette-accent-primary) !important;
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 9%, color-mix(in srgb, var(--polyprism-palette-surface-elevated) 32%, transparent)) !important;
  border-radius: 0 9px 9px 0 !important;
  padding: 8px 14px !important;
  margin: 10px 0 !important;
}

pre:not([data-ag-plugin-ui] pre):not([data-polyprism-ui] pre) {
  background-color: color-mix(in srgb, var(--polyprism-palette-code-background) 78%, transparent) !important;
  backdrop-filter: blur(12px) saturate(150%);
  -webkit-backdrop-filter: blur(12px) saturate(150%);
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 85%, transparent) !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge),
    0 8px 22px -12px rgba(0, 0, 0, 0.38) !important;
}

[data-base-ui-portal] [role="dialog"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-base-ui-portal] [role="listbox"]:not(:empty):not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[role="listbox"]:not(:empty):not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[role="menu"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.settings-modal-container:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-optical-glass-bg-strong) !important;
  backdrop-filter: blur(24px) saturate(190%) !important;
  -webkit-backdrop-filter: blur(24px) saturate(190%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 24%, var(--polyprism-palette-border-default)) !important;
  border-radius: 13px !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge-strong),
    var(--polyprism-optical-shadow-float) !important;
}

[role="listbox"]:not(:empty):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  padding: 5px !important;
}

[role="listbox"] [role="option"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: 8px !important;
  transition: background-color 120ms ease, box-shadow 140ms ease !important;
}

[role="listbox"] [role="option"][aria-selected="true"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[role="listbox"] [role="option"][data-highlighted]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[role="listbox"] [role="option"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 16%, transparent) !important;
  box-shadow: inset 2.5px 0 0 var(--polyprism-palette-accent-primary) !important;
}

.toast-viewport [role="status"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.toast-viewport [data-toast]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 78%, transparent) !important;
  backdrop-filter: blur(22px) saturate(185%) !important;
  -webkit-backdrop-filter: blur(22px) saturate(185%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 26%, var(--polyprism-palette-border-default)) !important;
  border-radius: 12px !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge-strong),
    var(--polyprism-optical-shadow-float) !important;
}

[role="tooltip"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-tooltip-content]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
.react-tooltip:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 84%, transparent) !important;
  color: var(--polyprism-palette-text-primary) !important;
  backdrop-filter: blur(18px) saturate(180%) !important;
  -webkit-backdrop-filter: blur(18px) saturate(180%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 24%, var(--polyprism-palette-border-default)) !important;
  border-radius: 9px !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge),
    var(--polyprism-optical-shadow-card) !important;
}

/* Layer 4b: Prism liquid-glass Model Selector & Context Window / Quota popovers */
[data-base-ui-portal] .agy-overlay[role="menu"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-base-ui-portal] .agy-overlay[role="dialog"][data-popover-popup]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-elevated) 76%, transparent) !important;
  background-image: linear-gradient(
    155deg,
    color-mix(in srgb, var(--polyprism-palette-accent-primary) 13%, transparent) 0%,
    transparent 48%,
    color-mix(in srgb, var(--polyprism-palette-status-info) 9%, transparent) 100%
  ) !important;
  backdrop-filter: blur(26px) saturate(195%) !important;
  -webkit-backdrop-filter: blur(26px) saturate(195%) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 30%, var(--polyprism-palette-border-default)) !important;
  border-radius: 14px !important;
  box-shadow:
    inset 0 1px 0 var(--polyprism-optical-specular-edge-strong),
    0 0 0 1px color-mix(in srgb, var(--polyprism-palette-accent-primary) 10%, transparent),
    var(--polyprism-optical-shadow-float) !important;
}

[data-base-ui-portal] .agy-overlay[role="menu"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  padding: 6px !important;
}

[data-testid="model-selector-header"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-size: 11.5px !important;
  letter-spacing: 0.06em;
  padding: 4px 10px 6px !important;
  margin-bottom: 4px;
  border-bottom: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 72%, transparent);
  color: var(--polyprism-palette-text-muted) !important;
}

[data-base-ui-portal] .agy-overlay[role="menu"] .agy-overlay-item[role="menuitem"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: 8px !important;
  padding: 6px 10px !important;
  transition: background-color 140ms ease, box-shadow 160ms ease, color 140ms ease !important;
}

[data-base-ui-portal] .agy-overlay[role="menu"] .agy-overlay-item[role="menuitem"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover,
[data-base-ui-portal] .agy-overlay[role="menu"] .agy-overlay-item[role="menuitem"][data-highlighted]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-base-ui-portal] .agy-overlay[role="menu"] .agy-overlay-item[role="menuitem"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]):focus {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 16%, transparent) !important;
  color: var(--polyprism-palette-text-primary) !important;
  box-shadow:
    inset 2.5px 0 0 var(--polyprism-palette-accent-primary),
    inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-base-ui-portal] .agy-overlay[role="menu"] [data-highlighted] [data-testid="model-selector-icon"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--polyprism-palette-accent-primary) 70%, transparent));
}

[data-testid="model-selector-panel"] .rounded-full.bg-secondary:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 22%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-accent-primary) 42%, transparent) !important;
  color: var(--polyprism-palette-text-primary) !important;
  opacity: 1 !important;
  font-size: 11px !important;
  padding: 1px 7px !important;
}

[data-testid="model-selector-plan-footer"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  margin-top: 4px !important;
  padding: 7px 10px !important;
  border-radius: 9px !important;
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-base) 38%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 70%, transparent) !important;
}

[data-testid="context-usage-panel"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  padding: 14px !important;
  gap: 10px !important;
}

[data-testid="context-usage-panel"] > div:first-child:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-size: 11.5px !important;
  letter-spacing: 0.06em;
  color: var(--polyprism-palette-text-muted) !important;
}

[data-testid="context-usage-panel"] > div:nth-child(2) > span:first-child:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-weight: 600;
  color: var(--polyprism-palette-text-primary) !important;
}

[data-testid="context-usage-panel"] > div:nth-child(2) > span:last-child:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-family: var(--polyprism-typography-mono);
  font-size: 12px;
}

[data-testid="context-usage-panel"] [role="img"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  height: 8px !important;
  border-radius: 999px !important;
  background-color: color-mix(in srgb, var(--polyprism-palette-border-default) 44%, transparent) !important;
  box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.24) !important;
  padding: 1px !important;
  gap: 2px !important;
}

[data-testid="context-usage-panel"] [role="img"] > div:nth-child(1):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: 999px !important;
  background: linear-gradient(90deg, var(--polyprism-palette-accent-primary), var(--polyprism-palette-accent-hover)) !important;
  box-shadow: 0 0 10px color-mix(in srgb, var(--polyprism-palette-accent-primary) 55%, transparent) !important;
  transition: width 260ms ease;
}

[data-testid="context-usage-panel"] [role="img"] > div:nth-child(2):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: 999px !important;
  background: linear-gradient(
    90deg,
    var(--polyprism-palette-status-info),
    color-mix(in srgb, var(--polyprism-palette-accent-primary) 55%, var(--polyprism-palette-status-info))
  ) !important;
  box-shadow: 0 0 8px color-mix(in srgb, var(--polyprism-palette-status-info) 45%, transparent) !important;
  transition: width 260ms ease;
}

[data-testid="context-usage-panel"] dl:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  padding: 9px 11px !important;
  border-radius: 10px !important;
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-base) 36%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 72%, transparent) !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-testid="context-usage-panel"] dl > span:nth-of-type(1):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-palette-accent-primary) !important;
  box-shadow: 0 0 8px color-mix(in srgb, var(--polyprism-palette-accent-primary) 65%, transparent) !important;
}

[data-testid="context-usage-panel"] dl > span:nth-of-type(2):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: var(--polyprism-palette-status-info) !important;
  box-shadow: 0 0 8px color-mix(in srgb, var(--polyprism-palette-status-info) 55%, transparent) !important;
}

[data-testid="context-usage-panel"] dl > span:nth-of-type(3):not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: transparent !important;
  border: 1.5px solid color-mix(in srgb, var(--polyprism-palette-text-muted) 65%, transparent) !important;
}

[data-testid="context-usage-panel"] dl dd:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-family: var(--polyprism-typography-mono);
  font-size: 12.5px;
  font-weight: 600;
}

[data-testid="model-quota-panel"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  padding: 4px 8px 8px !important;
}

[data-testid="model-quota-panel"] > div:first-child:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-size: 11.5px !important;
  letter-spacing: 0.06em;
  padding: 2px 6px 6px !important;
}

[data-testid="model-quota-panel"] [role="group"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  padding: 8px !important;
  margin-bottom: 6px !important;
  border-radius: 10px !important;
  background-color: color-mix(in srgb, var(--polyprism-palette-surface-base) 34%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--polyprism-palette-border-subtle) 70%, transparent) !important;
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
}

[data-testid="model-quota-panel"] [role="group"] > [role="presentation"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  font-size: 12px !important;
  font-weight: 600 !important;
  padding: 0 4px 4px !important;
}

[data-testid="model-quota-panel"] [role="group"] > .grid:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  border-radius: 7px !important;
  padding: 4px 6px !important;
  transition: background-color 140ms ease;
}

[data-testid="model-quota-panel"] [role="group"] > .grid:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 10%, transparent) !important;
}

[data-testid="model-quota-panel"] [data-testid="quota-progress-circle"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  stroke-linecap: round !important;
  filter: drop-shadow(0 0 3px currentColor);
}

.agy-shortcut-keycap:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="model-selector-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="permissions-selector-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge) !important;
  border: 1px solid var(--polyprism-palette-border-subtle) !important;
}

[data-testid="model-selector-trigger"][aria-expanded="true"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]),
[data-testid="context-usage-indicator"][aria-expanded="true"]:not([data-polyprism-ui]):not([data-ag-plugin-ui]) {
  background-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 18%, transparent) !important;
  border-color: color-mix(in srgb, var(--polyprism-palette-accent-primary) 48%, transparent) !important;
  box-shadow:
    0 0 14px -4px color-mix(in srgb, var(--polyprism-palette-accent-primary) 55%, transparent),
    inset 0 1px 0 var(--polyprism-optical-specular-edge-strong) !important;
}

.agy-button:not([data-polyprism-ui]):not([data-ag-plugin-ui]):hover {
  box-shadow: inset 0 1px 0 var(--polyprism-optical-specular-edge);
}
`;
}
