/**
 * Semantic design-token compiler that translates theme.json into host CSS.
 * @module core/compiler
 */

import { buildBackdropCss, normalizeBackdropMode } from './backdrop.mjs';
import { buildMotionCss, normalizeMotionLevel } from './motion.mjs';
import { buildOpticalCss, normalizeOpticalMode } from './optical.mjs';
import { validateTheme } from './schema.mjs';

const TOKEN_ROOT_KEYS = ['palette', 'typography', 'geometry', 'motion', 'optical', 'syntax'];

/**
 * Flatten nested theme token branches into dot-path key/value pairs.
 * @param {import('./types.mjs').ThemeSpec} theme
 * @returns {Record<string, string>}
 */
export function flattenTokens(theme) {
  /** @type {Record<string, string>} */
  const flat = {};

  /**
   * @param {unknown} node
   * @param {string} prefix
   */
  const walk = (node, prefix) => {
    if (typeof node === 'string') {
      flat[prefix] = node;
      return;
    }
    if (node && typeof node === 'object' && !Array.isArray(node)) {
      for (const [k, v] of Object.entries(node)) {
        walk(v, `${prefix}.${k}`);
      }
    }
  };

  for (const branch of TOKEN_ROOT_KEYS) {
    walk(/** @type {Record<string, unknown>} */ (theme)[branch], branch);
  }
  return flat;
}

/**
 * Convert a dot-path token key into a `--polyprism-*` CSS custom property name.
 * @param {string} tokenPath
 * @returns {string}
 */
export function toPolyprismVarName(tokenPath) {
  return `--polyprism-${tokenPath
    .replace(/\./g, '-')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .toLowerCase()}`;
}

/**
 * Normalize a CSS declaration list for a selector block.
 * @param {string} selector
 * @param {Array<[string, string]>} entries
 * @returns {string}
 */
function formatRuleBlock(selector, entries) {
  const lines = entries.map(([name, value]) => `  ${name}: ${value};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}

/**
 * Compile a theme against a host token map and optional selector patches.
 * @param {{
 *   theme: import('./types.mjs').ThemeSpec,
 *   tokenMap: import('./types.mjs').HostTokenMap,
 *   patchesCss?: string,
 *   safeMode?: boolean,
 *   motionLevel?: 'off' | 'subtle' | 'expressive',
 *   opticalMode?: 'prism' | 'solid',
 *   backdropMode?: 'off' | 'gemini' | 'aurora' | 'starfield' | 'waves'
 * }} options
 * @returns {import('./types.mjs').CompileResult}
 */
export function compileTheme({
  theme,
  tokenMap,
  patchesCss = '',
  safeMode = false,
  motionLevel = 'subtle',
  opticalMode = 'prism',
  backdropMode = 'gemini',
}) {
  const validation = validateTheme(theme);
  if (!validation.ok) {
    throw new Error(`Invalid theme "${theme?.id ?? 'unknown'}": ${validation.errors.join(' ')}`);
  }

  const flat = flattenTokens(theme);
  const variablesMap = tokenMap?.variables ?? {};
  const staticVariables = tokenMap?.staticVariables ?? {};

  /** @type {Array<[string, string]>} */
  const polyprismVars = [];
  for (const [tokenKey, tokenVal] of Object.entries(flat)) {
    polyprismVars.push([toPolyprismVarName(tokenKey), tokenVal]);
  }

  /** @type {Array<[string, string]>} */
  const hostVars = [];
  /** @type {string[]} */
  const mappedHostVars = [];
  /** @type {string[]} */
  const seenHostVarSet = new Set();
  /** @type {string[]} */
  const unknownTokenRefs = [];
  const referencedTokens = new Set();

  for (const [tokenKey, targetSpec] of Object.entries(variablesMap)) {
    const tokenVal = flat[tokenKey];
    if (tokenVal === undefined) {
      unknownTokenRefs.push(tokenKey);
      continue;
    }
    referencedTokens.add(tokenKey);
    const targets = Array.isArray(targetSpec) ? targetSpec : [targetSpec];
    for (const varName of targets) {
      if (typeof varName !== 'string' || !varName.startsWith('--')) continue;
      hostVars.push([varName, tokenVal]);
      if (!seenHostVarSet.has(varName)) {
        seenHostVarSet.add(varName);
        mappedHostVars.push(varName);
      }
    }
  }

  for (const [varName, value] of Object.entries(staticVariables)) {
    if (typeof varName === 'string' && varName.startsWith('--') && typeof value === 'string') {
      hostVars.push([varName, value]);
    }
  }

  const unmappedTokens = Object.keys(flat).filter((key) => !referencedTokens.has(key));

  const useImportant = Boolean(tokenMap?.important);
  const rootSelector =
    typeof tokenMap?.rootSelector === 'string' && tokenMap.rootSelector.trim()
      ? tokenMap.rootSelector.trim()
      : ':root';
  const withImportance = (val) => (useImportant ? `${val} !important` : val);

  const sharedDeclarations = [
    ['color-scheme', withImportance(theme.appearance)],
    ...polyprismVars,
    ...hostVars.map(([name, val]) => /** @type {[string, string]} */ ([name, withImportance(val)])),
  ];

  const effectiveMotion = safeMode ? 'off' : normalizeMotionLevel(motionLevel);
  const effectiveOptical = safeMode ? 'solid' : normalizeOpticalMode(opticalMode);
  const effectiveBackdrop = safeMode ? 'off' : normalizeBackdropMode(backdropMode);
  const motionCss = buildMotionCss(theme, effectiveMotion);
  const opticalCss = buildOpticalCss(theme, effectiveOptical);
  const backdropCss = buildBackdropCss(theme, effectiveBackdrop);

  const trimmedPatches = patchesCss.trim();
  const mainParts = [
    `/* Polyprism theme: ${theme.id} (${theme.appearance})${safeMode ? ' [safe-mode]' : ''} [optical:${effectiveOptical}] [backdrop:${effectiveBackdrop}] [motion:${effectiveMotion}] */`,
    formatRuleBlock(rootSelector, sharedDeclarations),
  ];
  if (!safeMode && trimmedPatches) {
    mainParts.push(trimmedPatches);
  }
  mainParts.push(opticalCss);
  mainParts.push(backdropCss);
  mainParts.push(motionCss);

  const rawShadowPatches = tokenMap?.shadowPatches;
  const shadowPatchText = Array.isArray(rawShadowPatches)
    ? rawShadowPatches.join('\n').trim()
    : typeof rawShadowPatches === 'string'
      ? rawShadowPatches.trim()
      : '';

  const shadowParts = [
    `/* Polyprism shadow theme: ${theme.id} (${theme.appearance})${safeMode ? ' [safe-mode]' : ''} */`,
    formatRuleBlock(':host, :root', sharedDeclarations),
  ];
  if (!safeMode && shadowPatchText) {
    shadowParts.push(shadowPatchText);
  }

  return {
    themeId: theme.id,
    appearance: theme.appearance,
    antiFoucBg: theme.palette.surface.base,
    mainCss: `${mainParts.join('\n\n')}\n`,
    shadowCss: `${shadowParts.join('\n\n')}\n`,
    stats: {
      polyprismVarCount: polyprismVars.length,
      mappedHostVarCount: mappedHostVars.length,
      mappedHostVars,
      unmappedTokens,
      unknownTokenRefs,
      safeMode,
      motionLevel: effectiveMotion,
      opticalMode: effectiveOptical,
      backdropMode: effectiveBackdrop,
    },
  };
}
