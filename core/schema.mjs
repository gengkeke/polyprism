/**
 * Theme schema validation and WCAG 2.1 contrast auditing.
 * @module core/schema
 */

const REQUIRED_STRING_PATHS = [
  'id',
  'name',
  'palette.surface.base',
  'palette.surface.panel',
  'palette.surface.elevated',
  'palette.surface.overlay',
  'palette.text.primary',
  'palette.text.secondary',
  'palette.text.muted',
  'palette.accent.primary',
  'palette.accent.hover',
  'palette.accent.foreground',
  'palette.border.subtle',
  'palette.border.default',
  'palette.border.strong',
  'palette.status.info',
  'palette.status.success',
  'palette.status.warning',
  'palette.status.danger',
  'palette.code.background',
  'palette.code.text',
  'typography.sans',
  'typography.mono',
  'typography.baseSize',
  'typography.lineHeight',
  'geometry.radiusSm',
  'geometry.radiusMd',
  'geometry.radiusLg',
  'geometry.density',
  'motion.durationFast',
  'motion.durationNormal',
  'motion.easing',
];

const COLOR_PATHS = REQUIRED_STRING_PATHS.filter((p) => p.startsWith('palette.'));

/**
 * Read a dot-separated property path from an object.
 * @param {unknown} obj
 * @param {string} path
 * @returns {unknown}
 */
export function getByPath(obj, path) {
  let cur = obj;
  for (const key of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = /** @type {Record<string, unknown>} */ (cur)[key];
  }
  return cur;
}

/**
 * Parse a hex (`#RGB`, `#RRGGBB`, `#RRGGBBAA`) or `rgb()`/`rgba()` CSS color.
 * @param {string} raw
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
export function parseColor(raw) {
  if (typeof raw !== 'string') {
    throw new TypeError(`Expected color string, got ${typeof raw}`);
  }
  const value = raw.trim();

  if (value.startsWith('#')) {
    const hex = value.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) {
        throw new Error(`Invalid hex color: "${raw}"`);
      }
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].some(Number.isNaN)) {
        throw new Error(`Invalid hex color: "${raw}"`);
      }
      return { r, g, b, a };
    }
    throw new Error(`Unsupported hex color length: "${raw}"`);
  }

  const rgbMatch = value.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith('%')
        ? parseFloat(rgbMatch[4]) / 100
        : Number(rgbMatch[4]);
    }
    if ([r, g, b, a].some((n) => Number.isNaN(n) || n < 0) || r > 255 || g > 255 || b > 255 || a > 1) {
      throw new Error(`Out-of-range rgb(a) color: "${raw}"`);
    }
    return { r, g, b, a };
  }

  throw new Error(`Unsupported color format: "${raw}"`);
}

/**
 * Alpha-composite a foreground RGBA color over an opaque background RGB color.
 * @param {{ r: number, g: number, b: number, a: number }} fg
 * @param {{ r: number, g: number, b: number, a: number }} bg
 * @returns {{ r: number, g: number, b: number, a: number }}
 */
export function blendOver(fg, bg) {
  const alpha = fg.a;
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

/**
 * Compute WCAG 2.1 relative luminance for an RGB color (0..255 channels).
 * @param {{ r: number, g: number, b: number }} rgb
 * @returns {number}
 */
export function relativeLuminance(rgb) {
  const linearize = (channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const r = linearize(rgb.r);
  const g = linearize(rgb.g);
  const b = linearize(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Compute WCAG 2.1 contrast ratio between foreground and background colors.
 * Semi-transparent colors are composited against `baseBg` (defaults to black/opaque bg).
 * @param {string} fgRaw
 * @param {string} bgRaw
 * @param {string} [baseBgRaw]
 * @returns {number}
 */
export function contrastRatio(fgRaw, bgRaw, baseBgRaw = '#000000') {
  const base = parseColor(baseBgRaw);
  const bgParsed = parseColor(bgRaw);
  const bgOpaque = bgParsed.a < 1 ? blendOver(bgParsed, base) : bgParsed;
  const fgParsed = parseColor(fgRaw);
  const fgOpaque = fgParsed.a < 1 ? blendOver(fgParsed, bgOpaque) : fgParsed;

  const l1 = relativeLuminance(fgOpaque);
  const l2 = relativeLuminance(bgOpaque);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Validate a Polyprism theme object against the semantic schema.
 * @param {unknown} theme
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateTheme(theme) {
  /** @type {string[]} */
  const errors = [];

  if (!theme || typeof theme !== 'object' || Array.isArray(theme)) {
    return { ok: false, errors: ['Theme must be a non-null JSON object.'] };
  }

  const appearance = getByPath(theme, 'appearance');
  if (appearance !== 'dark' && appearance !== 'light') {
    errors.push(`"appearance" must be "dark" or "light", got ${JSON.stringify(appearance)}.`);
  }

  const id = getByPath(theme, 'id');
  if (typeof id === 'string' && !/^[a-z0-9][a-z0-9_-]*$/.test(id)) {
    errors.push(`"id" must match /^[a-z0-9][a-z0-9_-]*$/, got "${id}".`);
  }

  for (const path of REQUIRED_STRING_PATHS) {
    const val = getByPath(theme, path);
    if (typeof val !== 'string' || val.trim().length === 0) {
      errors.push(`Missing or empty string at "${path}".`);
    }
  }

  for (const colorPath of COLOR_PATHS) {
    const val = getByPath(theme, colorPath);
    if (typeof val === 'string' && val.trim().length > 0) {
      try {
        parseColor(val);
      } catch (err) {
        errors.push(`Invalid color at "${colorPath}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Audit a valid theme against WCAG 2.1 AA thresholds.
 * @param {import('./types.mjs').ThemeSpec} theme
 * @returns {import('./types.mjs').WcagAuditResult}
 */
export function auditThemeContrast(theme) {
  const base = theme.palette.surface.base;
  const panel = theme.palette.surface.panel;
  const overlay = theme.palette.surface.overlay;

  const specs = [
    { pair: 'text.primary / surface.base', fg: theme.palette.text.primary, bg: base, threshold: 4.5 },
    { pair: 'text.primary / surface.panel', fg: theme.palette.text.primary, bg: panel, threshold: 4.5 },
    { pair: 'text.primary / surface.overlay', fg: theme.palette.text.primary, bg: overlay, threshold: 4.5 },
    { pair: 'text.secondary / surface.base', fg: theme.palette.text.secondary, bg: base, threshold: 4.5 },
    { pair: 'text.secondary / surface.panel', fg: theme.palette.text.secondary, bg: panel, threshold: 4.5 },
    { pair: 'text.muted / surface.base', fg: theme.palette.text.muted, bg: base, threshold: 3.0 },
    { pair: 'text.muted / surface.panel', fg: theme.palette.text.muted, bg: panel, threshold: 3.0 },
    { pair: 'accent.foreground / accent.primary', fg: theme.palette.accent.foreground, bg: theme.palette.accent.primary, threshold: 4.5 },
    { pair: 'code.text / code.background', fg: theme.palette.code.text, bg: theme.palette.code.background, threshold: 4.5 },
  ];

  const checks = specs.map((item) => {
    const ratio = Number(contrastRatio(item.fg, item.bg, base).toFixed(2));
    return {
      pair: item.pair,
      fg: item.fg,
      bg: item.bg,
      ratio,
      threshold: item.threshold,
      pass: ratio >= item.threshold,
    };
  });

  return {
    ok: checks.every((c) => c.pass),
    appearance: theme.appearance,
    checks,
  };
}
