/**
 * VS Code theme JSON/JSONC importer with `include` resolution and WCAG 2.1 AA contrast auto-fix.
 * @module core/import-vscode
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import {
  auditThemeContrast,
  blendOver,
  contrastRatio,
  parseColor,
  relativeLuminance,
  validateTheme,
} from './schema.mjs';
import { getUserPaths } from './state.mjs';

/**
 * Strip `//` line comments, `/* ... *\/` block comments, and trailing commas from JSONC text
 * using a character-level scanner that preserves string literals.
 * @param {string} rawText
 * @returns {string}
 */
export function stripJsonc(rawText) {
  let out = '';
  let inString = false;
  let escaped = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    const next = rawText[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      } else if (ch === '\n') {
        out += ch;
      }
      continue;
    }

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    out += ch;
  }

  // Second pass: remove trailing commas outside string literals
  let cleaned = '';
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      cleaned += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      cleaned += ch;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) j++;
      if (out[j] === '}' || out[j] === ']') {
        continue;
      }
    }
    cleaned += ch;
  }

  return cleaned;
}

/**
 * Parse JSONC text cleanly.
 * @param {string} rawText
 * @returns {any}
 */
export function parseJsonc(rawText) {
  return JSON.parse(stripJsonc(rawText));
}

/**
 * Convert an RGB(A) color object to `#RRGGBB`.
 * @param {{ r: number, g: number, b: number }} rgb
 * @returns {string}
 */
function rgbToHex({ r, g, b }) {
  const clampByte = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${clampByte(r)}${clampByte(g)}${clampByte(b)}`.toUpperCase();
}

/**
 * Mix two opaque hex/rgb colors (`t` in `0..1`, where `1` is `c2`).
 * @param {string} c1
 * @param {string} c2
 * @param {number} t
 * @param {string} [baseBg]
 * @returns {string}
 */
function mixColors(c1, c2, t, baseBg = '#000000') {
  const base = parseColor(baseBg);
  const p1 = parseColor(c1);
  const o1 = p1.a < 1 ? blendOver(p1, base) : p1;
  const p2 = parseColor(c2);
  const o2 = p2.a < 1 ? blendOver(p2, base) : p2;
  return rgbToHex({
    r: o1.r * (1 - t) + o2.r * t,
    g: o1.g * (1 - t) + o2.g * t,
    b: o1.b * (1 - t) + o2.b * t,
  });
}

/**
 * Normalize a color to opaque `#RRGGBB`, compositing alpha over `baseBg`.
 * @param {string | undefined} raw
 * @param {string} fallback
 * @param {string} [baseBg]
 * @returns {string}
 */
function normalizeOpaqueHex(raw, fallback, baseBg = '#000000') {
  if (typeof raw !== 'string' || !raw.trim()) return fallback;
  try {
    const parsed = parseColor(raw);
    if (parsed.a < 1) {
      return rgbToHex(blendOver(parsed, parseColor(baseBg)));
    }
    return rgbToHex(parsed);
  } catch {
    return fallback;
  }
}

/**
 * Adjust a foreground color toward white or black until it satisfies `minRatio` over `bgHex`.
 * @param {string} fgHex
 * @param {string} bgHex
 * @param {number} minRatio
 * @returns {{ color: string, adjusted: boolean, ratio: number }}
 */
export function adjustColorForContrast(fgHex, bgHex, minRatio) {
  const initialRatio = Number(contrastRatio(fgHex, bgHex, bgHex).toFixed(2));
  if (initialRatio >= minRatio) {
    return { color: fgHex, adjusted: false, ratio: initialRatio };
  }

  const bgLum = relativeLuminance(parseColor(bgHex));
  const primaryTarget = bgLum < 0.5 ? '#FFFFFF' : '#000000';
  const secondaryTarget = bgLum < 0.5 ? '#000000' : '#FFFFFF';

  for (const target of [primaryTarget, secondaryTarget]) {
    let lo = 0;
    let hi = 1;
    const maxCandidate = mixColors(fgHex, target, 1, bgHex);
    if (contrastRatio(maxCandidate, bgHex, bgHex) < minRatio) {
      continue;
    }
    for (let iter = 0; iter < 18; iter++) {
      const mid = (lo + hi) / 2;
      const cand = mixColors(fgHex, target, mid, bgHex);
      if (contrastRatio(cand, bgHex, bgHex) >= minRatio) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    const finalColor = mixColors(fgHex, target, hi, bgHex);
    return {
      color: finalColor,
      adjusted: true,
      ratio: Number(contrastRatio(finalColor, bgHex, bgHex).toFixed(2)),
    };
  }

  return { color: primaryTarget, adjusted: true, ratio: Number(contrastRatio(primaryTarget, bgHex, bgHex).toFixed(2)) };
}

/**
 * Convert an arbitrary theme name into a valid Polyprism kebab-case theme ID.
 * @param {string} name
 * @returns {string}
 */
export function slugifyThemeId(name) {
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '');
  if (!slug || !/^[a-z0-9]/.test(slug)) {
    return 'imported-theme';
  }
  return slug;
}

/**
 * Pick the first valid color from a VS Code `colors` map by candidate key order.
 * @param {Record<string, string>} colors
 * @param {string[]} keys
 * @param {string[]} usedKeys
 * @returns {string | undefined}
 */
function pickColor(colors, keys, usedKeys) {
  for (const key of keys) {
    const val = colors[key];
    if (typeof val === 'string' && val.trim()) {
      try {
        parseColor(val);
        usedKeys.push(key);
        return val;
      } catch {
        // ignore unparseable color values
      }
    }
  }
  return undefined;
}

/**
 * Import a VS Code theme JSON/JSONC object or string into a validated Polyprism ThemeSpec.
 * @param {string | Record<string, any>} rawContentOrObj
 * @param {{ id?: string, name?: string, autoFixContrast?: boolean }} [options]
 * @returns {{
 *   theme: import('./types.mjs').ThemeSpec,
 *   wcag: import('./types.mjs').WcagAuditResult,
 *   adjustments: Array<{ token: string, from: string, to: string, reason: string }>,
 *   mappedVsCodeKeys: string[]
 * }}
 */
export function importVsCodeTheme(
  rawContentOrObj,
  { id, name, autoFixContrast = true } = {}
) {
  const parsed =
    typeof rawContentOrObj === 'string' ? parseJsonc(rawContentOrObj) : rawContentOrObj;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('VS Code theme must be a JSON/JSONC object.');
  }

  const colors = /** @type {Record<string, string>} */ (
    parsed.colors && typeof parsed.colors === 'object' ? parsed.colors : {}
  );
  const mappedVsCodeKeys = [];

  const rawBaseCandidate = pickColor(colors, ['editor.background'], mappedVsCodeKeys);
  let appearance = /** @type {'dark' | 'light'} */ ('dark');
  const rawType = String(parsed.type ?? '').toLowerCase();
  if (rawType === 'light' || rawType === 'hclight') {
    appearance = 'light';
  } else if (rawType === 'dark' || rawType === 'hc' || rawType === 'hcdark') {
    appearance = 'dark';
  } else if (rawBaseCandidate) {
    try {
      appearance = relativeLuminance(parseColor(rawBaseCandidate)) > 0.4 ? 'light' : 'dark';
    } catch {
      appearance = 'dark';
    }
  }

  const defaults =
    appearance === 'light'
      ? {
          base: '#F6F8FA',
          panel: '#EDF1F5',
          elevated: '#FFFFFF',
          overlay: '#E4E9F0',
          textPrimary: '#1F2328',
          textSecondary: '#424A53',
          textMuted: '#656D76',
          accent: '#2563EB',
          accentHover: '#1D4ED8',
          accentFg: '#FFFFFF',
          borderSubtle: '#E1E6EC',
          borderDefault: '#D0D7DE',
          borderStrong: '#8C959F',
          info: '#0969DA',
          success: '#1A7F37',
          warning: '#9A6700',
          danger: '#CF222E',
          codeBg: '#EFF2F5',
          codeText: '#1F2328',
        }
      : {
          base: '#0F141B',
          panel: '#151B24',
          elevated: '#1B2330',
          overlay: '#232D3D',
          textPrimary: '#E6EDF3',
          textSecondary: '#B3C0CF',
          textMuted: '#7D8A99',
          accent: '#38BDF8',
          accentHover: '#7DD3FC',
          accentFg: '#08121E',
          borderSubtle: '#1E2733',
          borderDefault: '#2D394A',
          borderStrong: '#46576E',
          info: '#38BDF8',
          success: '#34D399',
          warning: '#FBBF24',
          danger: '#F87171',
          codeBg: '#0B1017',
          codeText: '#E6EDF3',
        };

  const base = normalizeOpaqueHex(rawBaseCandidate, defaults.base);
  const panel = normalizeOpaqueHex(
    pickColor(colors, ['sideBar.background', 'activityBar.background', 'panel.background'], mappedVsCodeKeys),
    mixColors(base, appearance === 'dark' ? '#FFFFFF' : '#000000', 0.04, base),
    base
  );
  const elevated = normalizeOpaqueHex(
    pickColor(
      colors,
      ['editorWidget.background', 'menu.background', 'quickInput.background', 'tab.activeBackground'],
      mappedVsCodeKeys
    ),
    mixColors(base, appearance === 'dark' ? '#FFFFFF' : '#FFFFFF', 0.07, base),
    base
  );
  const overlay = normalizeOpaqueHex(
    pickColor(colors, ['dropdown.background', 'input.background'], mappedVsCodeKeys),
    mixColors(panel, appearance === 'dark' ? '#FFFFFF' : '#000000', 0.06, base),
    base
  );

  let textPrimary = normalizeOpaqueHex(
    pickColor(colors, ['editor.foreground', 'foreground'], mappedVsCodeKeys),
    defaults.textPrimary,
    base
  );
  let textSecondary = normalizeOpaqueHex(
    pickColor(colors, ['sideBar.foreground', 'tab.inactiveForeground'], mappedVsCodeKeys),
    mixColors(textPrimary, base, 0.25, base),
    base
  );
  let textMuted = normalizeOpaqueHex(
    pickColor(colors, ['descriptionForeground', 'editorLineNumber.foreground'], mappedVsCodeKeys),
    mixColors(textPrimary, base, 0.45, base),
    base
  );

  const accentPrimary = normalizeOpaqueHex(
    pickColor(colors, ['button.background', 'focusBorder', 'textLink.foreground'], mappedVsCodeKeys),
    defaults.accent,
    base
  );
  const accentHover = normalizeOpaqueHex(
    pickColor(colors, ['button.hoverBackground', 'textLink.activeForeground'], mappedVsCodeKeys),
    mixColors(accentPrimary, appearance === 'dark' ? '#FFFFFF' : '#000000', 0.16, base),
    base
  );
  let accentForeground = normalizeOpaqueHex(
    pickColor(colors, ['button.foreground'], mappedVsCodeKeys),
    relativeLuminance(parseColor(accentPrimary)) > 0.45 ? '#0B0F17' : '#FFFFFF',
    accentPrimary
  );

  const borderSubtle = normalizeOpaqueHex(
    pickColor(colors, ['sideBar.border', 'editorGroup.border'], mappedVsCodeKeys),
    defaults.borderSubtle,
    base
  );
  const borderDefault = normalizeOpaqueHex(
    pickColor(colors, ['panel.border', 'widget.border', 'input.border'], mappedVsCodeKeys),
    defaults.borderDefault,
    base
  );
  const borderStrong = normalizeOpaqueHex(
    pickColor(colors, ['focusBorder', 'contrastBorder'], mappedVsCodeKeys),
    defaults.borderStrong,
    base
  );

  const statusInfo = normalizeOpaqueHex(
    pickColor(colors, ['editorInfo.foreground', 'notificationsInfoIcon.foreground'], mappedVsCodeKeys),
    defaults.info,
    base
  );
  const statusSuccess = normalizeOpaqueHex(
    pickColor(colors, ['testing.iconPassed', 'gitDecoration.addedResourceForeground'], mappedVsCodeKeys),
    defaults.success,
    base
  );
  const statusWarning = normalizeOpaqueHex(
    pickColor(colors, ['editorWarning.foreground', 'list.warningForeground'], mappedVsCodeKeys),
    defaults.warning,
    base
  );
  const statusDanger = normalizeOpaqueHex(
    pickColor(colors, ['editorError.foreground', 'errorForeground'], mappedVsCodeKeys),
    defaults.danger,
    base
  );

  const codeBackground = normalizeOpaqueHex(
    pickColor(colors, ['textCodeBlock.background', 'editor.background'], mappedVsCodeKeys),
    mixColors(base, appearance === 'dark' ? '#000000' : '#000000', 0.03, base),
    base
  );
  let codeText = normalizeOpaqueHex(
    pickColor(colors, ['editor.foreground', 'foreground'], mappedVsCodeKeys),
    textPrimary,
    codeBackground
  );

  const adjustments = [];
  if (autoFixContrast) {
    const fixAgainstSurfaces = (tokenName, current, minRatio, surfaces) => {
      let next = current;
      for (const bg of surfaces) {
        if (!bg) continue;
        if (contrastRatio(next, bg, bg) < minRatio) {
          next = adjustColorForContrast(next, bg, minRatio).color;
        }
      }
      if (next !== current) {
        adjustments.push({
          token: tokenName,
          from: current,
          to: next,
          reason: `WCAG AA contrast >= ${minRatio}:1`,
        });
      }
      return next;
    };

    textPrimary = fixAgainstSurfaces('palette.text.primary', textPrimary, 4.5, [base, panel, overlay]);
    textSecondary = fixAgainstSurfaces('palette.text.secondary', textSecondary, 4.5, [base, panel]);
    textMuted = fixAgainstSurfaces('palette.text.muted', textMuted, 3.0, [base, panel]);
    accentForeground = fixAgainstSurfaces('palette.accent.foreground', accentForeground, 4.5, [accentPrimary]);
    codeText = fixAgainstSurfaces('palette.code.text', codeText, 4.5, [codeBackground]);
  }

  const resolvedName = String(name || parsed.name || id || 'Imported VS Code Theme').trim();
  const resolvedId = id ? slugifyThemeId(id) : slugifyThemeId(resolvedName);

  /** @type {import('./types.mjs').ThemeSpec} */
  const theme = {
    id: resolvedId,
    name: resolvedName,
    description: `Imported from VS Code theme "${parsed.name ?? resolvedName}"`,
    appearance,
    palette: {
      surface: { base, panel, elevated, overlay },
      text: { primary: textPrimary, secondary: textSecondary, muted: textMuted },
      accent: { primary: accentPrimary, hover: accentHover, foreground: accentForeground },
      border: { subtle: borderSubtle, default: borderDefault, strong: borderStrong },
      status: { info: statusInfo, success: statusSuccess, warning: statusWarning, danger: statusDanger },
      code: { background: codeBackground, text: codeText },
    },
    typography: {
      sans: '"Inter", "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif',
      mono: '"JetBrains Mono", "Cascadia Code", "Consolas", monospace',
      baseSize: '13.5px',
      lineHeight: '1.55',
    },
    geometry: {
      radiusSm: '6px',
      radiusMd: '10px',
      radiusLg: '14px',
      density: 'comfortable',
    },
    motion: {
      durationFast: '120ms',
      durationNormal: '220ms',
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
  };

  const schemaRes = validateTheme(theme);
  if (!schemaRes.ok) {
    throw new Error(`Imported theme failed validation: ${schemaRes.errors.join(' ')}`);
  }

  const wcag = auditThemeContrast(theme);
  return {
    theme,
    wcag,
    adjustments,
    mappedVsCodeKeys: Array.from(new Set(mappedVsCodeKeys)),
  };
}

/**
 * Recursively load a VS Code theme JSON/JSONC file resolving `include` chains (max depth 3).
 * @param {string} filePath
 * @param {number} [depth]
 * @returns {Promise<Record<string, any>>}
 */
async function loadVsCodeThemeWithIncludes(filePath, depth = 0) {
  if (depth > 3) {
    throw new Error(`VS Code theme include depth exceeded at ${filePath}`);
  }
  const raw = await readFile(filePath, 'utf8');
  const parsed = parseJsonc(raw);
  if (typeof parsed.include === 'string' && parsed.include.trim()) {
    const parentPath = resolve(dirname(filePath), parsed.include);
    const baseObj = await loadVsCodeThemeWithIncludes(parentPath, depth + 1);
    return {
      ...baseObj,
      ...parsed,
      colors: {
        ...(baseObj.colors || {}),
        ...(parsed.colors || {}),
      },
    };
  }
  return parsed;
}

/**
 * Import a VS Code `.json`/`.jsonc` file, optionally saving it into `user/themes/<id>.json`.
 * @param {string} filePath
 * @param {{
 *   id?: string,
 *   name?: string,
 *   autoFixContrast?: boolean,
 *   save?: boolean,
 *   userDir?: string
 * }} [options]
 */
export async function importVsCodeThemeFile(
  filePath,
  { id, name, autoFixContrast = true, save = false, userDir } = {}
) {
  const absPath = resolve(filePath);
  const merged = await loadVsCodeThemeWithIncludes(absPath);
  const fallbackName = merged.name || basename(absPath).replace(/\.(jsonc?|theme\.json)$/i, '');
  const result = importVsCodeTheme(merged, {
    id,
    name: name ?? fallbackName,
    autoFixContrast,
  });

  let savedPath = null;
  if (save) {
    const paths = getUserPaths(userDir);
    await mkdir(paths.themesDir, { recursive: true });
    savedPath = join(paths.themesDir, `${result.theme.id}.json`);
    await writeFile(savedPath, `${JSON.stringify(result.theme, null, 2)}\n`, 'utf8');
  }

  return {
    ...result,
    sourcePath: absPath,
    savedPath,
  };
}
