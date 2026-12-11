import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileTheme } from '../core/compiler.mjs';
import { buildMotionCss } from '../core/motion.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('buildMotionCss handles off, subtle, and expressive with reduced-motion and plugin UI guards', async () => {
  const theme = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));

  const offCss = buildMotionCss(theme, 'off');
  assert.ok(offCss.includes('--polyprism-motion-duration-fast: 0ms;'));
  assert.equal(offCss.includes('@keyframes'), false);

  const subtleCss = buildMotionCss(theme, 'subtle');
  assert.ok(subtleCss.includes('@media (prefers-reduced-motion: no-preference)'));
  assert.ok(subtleCss.includes('polyprism-fade-in'));
  assert.ok(subtleCss.includes(':not([data-ag-plugin-ui] *)'));
  assert.equal(subtleCss.includes('polyprism-prism-sheen'), false);

  const expressiveCss = buildMotionCss(theme, 'expressive');
  assert.ok(expressiveCss.includes('polyprism-prism-sheen'));
  assert.ok(expressiveCss.includes('polyprism-stream-pulse'));
  assert.ok(expressiveCss.includes(':not([data-ag-plugin-ui] *)'));
});

test('compileTheme respects motionLevel and forces motion off in safeMode', async () => {
  const theme = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));
  const tokenMap = JSON.parse(
    await readFile(join(ROOT_DIR, 'hosts', 'antigravity', 'tokens.json'), 'utf8')
  );

  const expressive = compileTheme({ theme, tokenMap, motionLevel: 'expressive', safeMode: false });
  assert.equal(expressive.stats.motionLevel, 'expressive');
  assert.ok(expressive.mainCss.includes('polyprism-prism-sheen'));

  const safe = compileTheme({ theme, tokenMap, motionLevel: 'expressive', safeMode: true });
  assert.equal(safe.stats.motionLevel, 'off');
  assert.equal(safe.mainCss.includes('polyprism-prism-sheen'), false);
  assert.ok(safe.mainCss.includes('/* Polyprism motion: off */'));
});
