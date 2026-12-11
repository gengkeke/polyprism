import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileTheme } from '../core/compiler.mjs';
import { MARKER_END, MARKER_START, removeMarkerBlock, upsertMarkerBlock } from '../core/markers.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

test('compileTheme outputs mainCss, shadowCss, antiFoucBg, and respects safeMode', async () => {
  const theme = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));
  const tokenMap = JSON.parse(
    await readFile(join(ROOT_DIR, 'hosts', 'antigravity', 'tokens.json'), 'utf8')
  );
  const patchesCss = '/* custom-patch-sentinel */\nbody { letter-spacing: 0.01em; }';

  const normal = compileTheme({ theme, tokenMap, patchesCss, safeMode: false });
  assert.equal(normal.themeId, 'nebula');
  assert.equal(normal.appearance, 'dark');
  assert.equal(normal.antiFoucBg, theme.palette.surface.base);
  assert.ok(normal.stats.mappedHostVarCount > 0);
  assert.equal(normal.stats.unknownTokenRefs.length, 0);
  assert.ok(normal.mainCss.includes(`--polyprism-palette-surface-base: ${theme.palette.surface.base};`));
  assert.ok(normal.mainCss.includes(`--background: ${theme.palette.surface.base} !important;`));
  assert.ok(normal.mainCss.includes(':root, body, body.theme-light, body.theme-dark'));
  assert.ok(normal.mainCss.includes('custom-patch-sentinel'));
  assert.ok(normal.shadowCss.includes(':host, :root'));
  assert.ok(normal.shadowCss.includes('var(--polyprism-palette-text-primary)'));

  const safe = compileTheme({ theme, tokenMap, patchesCss, safeMode: true });
  assert.equal(safe.stats.safeMode, true);
  assert.equal(safe.mainCss.includes('custom-patch-sentinel'), false);
  assert.equal(safe.shadowCss.includes('var(--polyprism-palette-text-primary)'), false);
});

test('upsertMarkerBlock and removeMarkerBlock preserve user CSS idempotently', () => {
  const userCss = '/* user top */\n.my-class { color: red; }\n\n/* user bottom */';
  const injected1 = upsertMarkerBlock(userCss, ':root { --x: 1; }');
  assert.ok(injected1.includes('/* user top */'));
  assert.ok(injected1.includes('/* user bottom */'));
  assert.ok(injected1.includes(MARKER_START));
  assert.ok(injected1.includes(MARKER_END));

  const injected2 = upsertMarkerBlock(injected1, ':root { --x: 2; }');
  assert.equal(injected2.split(MARKER_START).length - 1, 1);
  assert.ok(injected2.includes(':root { --x: 2; }'));
  assert.equal(injected2.includes(':root { --x: 1; }'), false);

  const removed = removeMarkerBlock(injected2);
  assert.equal(removed.includes(MARKER_START), false);
  assert.equal(removed.includes(':root { --x: 2; }'), false);
  assert.ok(removed.includes('.my-class { color: red; }'));
  assert.ok(removed.includes('/* user bottom */'));
});
