/**
 * Motion & micro-interaction CSS generator with reduced-motion and plugin-UI guards.
 * @module core/motion
 */

export const MOTION_LEVELS = Object.freeze(['off', 'subtle', 'expressive']);

/**
 * Normalize a motion intensity level, falling back to `'subtle'`.
 * @param {string | undefined | null} level
 * @returns {'off' | 'subtle' | 'expressive'}
 */
export function normalizeMotionLevel(level) {
  if (level === 'off' || level === 'subtle' || level === 'expressive') {
    return level;
  }
  return 'subtle';
}

/**
 * Resolve effective motion level from user config (`motionLevel` + legacy `motionEnabled`).
 * @param {{ motionLevel?: string, motionEnabled?: boolean }} [config]
 * @returns {'off' | 'subtle' | 'expressive'}
 */
export function resolveConfigMotionLevel(config = {}) {
  if (config.motionLevel) {
    return normalizeMotionLevel(config.motionLevel);
  }
  if (config.motionEnabled === false) {
    return 'off';
  }
  return 'subtle';
}

/**
 * Generate motion CSS for a theme at the given intensity level.
 * Strictly scopes rules inside `@media (prefers-reduced-motion: no-preference)` and
 * excludes `[data-ag-plugin-ui]` elements.
 * @param {import('./types.mjs').ThemeSpec} theme
 * @param {'off' | 'subtle' | 'expressive'} [level]
 * @returns {string}
 */
export function buildMotionCss(theme, level = 'subtle') {
  const normalized = normalizeMotionLevel(level);
  const fast = theme?.motion?.durationFast ?? '120ms';
  const normal = theme?.motion?.durationNormal ?? '220ms';
  const easing = theme?.motion?.easing ?? 'cubic-bezier(0.22, 1, 0.36, 1)';

  if (normalized === 'off') {
    return [
      '/* Polyprism motion: off */',
      ':root {',
      '  --polyprism-motion-duration-fast: 0ms;',
      '  --polyprism-motion-duration-normal: 0ms;',
      '}',
    ].join('\n');
  }

  const subtleBlock = `/* Polyprism motion: ${normalized} */
@media (prefers-reduced-motion: no-preference) {
  @keyframes polyprism-fade-in {
    from { opacity: 0.92; transform: translateY(2px); }
    to { opacity: 1; transform: translateY(0); }
  }

  button:not([data-ag-plugin-ui] *),
  a:not([data-ag-plugin-ui] *),
  input:not([data-ag-plugin-ui] *),
  textarea:not([data-ag-plugin-ui] *),
  [role="button"]:not([data-ag-plugin-ui] *) {
    transition:
      background-color ${fast} ${easing},
      border-color ${fast} ${easing},
      color ${fast} ${easing},
      box-shadow ${fast} ${easing};
  }

  textarea:focus-visible:not([data-ag-plugin-ui] *),
  input:focus-visible:not([data-ag-plugin-ui] *) {
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--polyprism-palette-accent-primary) 32%, transparent);
  }

  [data-message-id]:not([data-ag-plugin-ui] *),
  [role="article"]:not([data-ag-plugin-ui] *) {
    animation: polyprism-fade-in ${normal} ${easing};
  }
}`;

  if (normalized === 'subtle') {
    return subtleBlock;
  }

  // Expressive layer adds damped-spring micro-choreography, prism sheen, and tactile press feedback
  const springEase = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
  const expressiveBlock = `
@media (prefers-reduced-motion: no-preference) {
  @keyframes polyprism-prism-sheen {
    0% { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }

  @keyframes polyprism-stream-pulse {
    0%, 100% { opacity: 0.72; }
    50% { opacity: 1; }
  }

  @keyframes polyprism-spring-in {
    0% { opacity: 0.65; transform: translateY(4px) scale(0.985); }
    70% { opacity: 1; transform: translateY(-0.5px) scale(1.002); }
    100% { opacity: 1; transform: translateY(0) scale(1); }
  }

  .surface-composer:not([data-ag-plugin-ui]):not([data-polyprism-ui]) {
    transition: background ${normal} ${easing}, box-shadow ${normal} ${easing}, transform 240ms ${springEase};
  }

  .agy-button:not([data-ag-plugin-ui]):not([data-polyprism-ui]),
  [data-testid="conversation-row-sidebar"]:not([data-ag-plugin-ui]):not([data-polyprism-ui]) {
    transition: background-color ${fast} ${easing}, box-shadow ${fast} ${easing}, transform 180ms ${springEase};
  }

  .agy-button:not([data-ag-plugin-ui]):not([data-polyprism-ui]):active {
    transform: scale(0.98);
  }

  [data-base-ui-portal] [role="dialog"]:not([data-ag-plugin-ui]):not([data-polyprism-ui]),
  [data-base-ui-portal] [role="listbox"]:not([data-ag-plugin-ui]):not([data-polyprism-ui]),
  [data-base-ui-portal] [role="menu"]:not([data-ag-plugin-ui]):not([data-polyprism-ui]),
  .agy-user-bubble-frame:not([data-ag-plugin-ui]):not([data-polyprism-ui]) {
    animation: polyprism-spring-in 260ms ${springEase};
  }

  button[data-variant="primary"]:not([data-ag-plugin-ui] *):hover,
  .cta:not([data-ag-plugin-ui] *):hover {
    background-image: linear-gradient(
      115deg,
      transparent 0%,
      color-mix(in srgb, var(--polyprism-palette-accent-foreground) 16%, transparent) 45%,
      transparent 90%
    );
    background-size: 200% 100%;
    animation: polyprism-prism-sheen 650ms ${easing} 1;
  }

  [data-card]:not([data-ag-plugin-ui] *):hover,
  .card:not([data-ag-plugin-ui] *):hover {
    transform: translateY(-1px);
    transition: transform 200ms ${springEase}, box-shadow ${normal} ${easing};
  }

  [data-streaming="true"]:not([data-ag-plugin-ui] *) {
    animation: polyprism-stream-pulse 1.6s ease-in-out infinite;
  }
}`;

  return `${subtleBlock}\n${expressiveBlock}`;
}
