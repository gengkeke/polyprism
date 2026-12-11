import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileTheme } from '../core/compiler.mjs';
import { buildOpticalCss } from '../core/optical.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');

const EXPECTED_SYNTAX_VARS = [
  '--syntax-comment',
  '--syntax-punctuation',
  '--syntax-property',
  '--syntax-deleted',
  '--syntax-inserted',
  '--syntax-tag',
  '--syntax-constant',
  '--syntax-number',
  '--syntax-string',
  '--syntax-attr-name',
  '--syntax-builtin',
  '--syntax-operator',
  '--syntax-variable',
  '--syntax-attr-value',
  '--syntax-keyword',
  '--syntax-function',
  '--syntax-class-name',
  '--syntax-regex',
  '--syntax-default-fg',
];

test('buildOpticalCss generates prism backdrop-filter, specular edge, and plugin UI exclusions', async () => {
  const theme = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));

  const solidCss = buildOpticalCss(theme, 'solid');
  assert.ok(solidCss.includes('/* Polyprism optical: solid */'));
  assert.equal(solidCss.includes('backdrop-filter'), false);

  const prismCss = buildOpticalCss(theme, 'prism');
  assert.ok(prismCss.includes('backdrop-filter:'));
  assert.ok(prismCss.includes('--polyprism-optical-specular-edge'));
  assert.ok(prismCss.includes('.agy-shell:not([data-polyprism-ui]):not([data-ag-plugin-ui])::before'));
  assert.ok(prismCss.includes('[data-testid="sidebar-split"] > :first-child'));
  assert.ok(prismCss.includes('.bg-sidebar:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[role="navigation"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="project-header"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-main-content-body="true"]:not([data-has-browser-hole="true"])'));
  assert.ok(prismCss.includes('border: none !important;'));
  assert.ok(prismCss.includes('border-radius: 0 !important;'));
  assert.ok(prismCss.includes('margin: 0 !important;'));
  assert.ok(prismCss.includes('[data-testid="window-controls-reserve"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="pane-titlebar-toolbar"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="changed-files-card"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('background-color: transparent !important;'));
  assert.ok(prismCss.includes('[data-testid="conversation-view"] div.pointer-events-none.absolute.bottom-0'));
  assert.ok(prismCss.includes('background-image: none !important;'));
  assert.ok(prismCss.includes('.agy-overlay[role="menu"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('.agy-overlay[role="dialog"][data-popover-popup]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="model-selector-header"]'));
  assert.ok(prismCss.includes('[data-testid="model-selector-plan-footer"]'));
  assert.ok(prismCss.includes('[data-testid="context-usage-panel"]'));
  assert.ok(prismCss.includes('[data-testid="model-quota-panel"]'));
  assert.ok(prismCss.includes('[data-testid="quota-progress-circle"]'));
  assert.ok(prismCss.includes('[data-testid="tool-group-collapsible"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="thinking-collapsible-trigger"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="conversation-view"] :not(pre) > code:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="conversation-view"] table:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[data-testid="conversation-view"] blockquote:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[role="listbox"]:not(:empty):not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('.toast-viewport [role="status"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('[role="tooltip"]:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('.surface-composer:not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
  assert.ok(prismCss.includes('background: var(--polyprism-optical-glass-bg) !important;'));
  assert.equal(prismCss.includes('background: var(--polyprism-optical-prism-rim-focus)'), false);
  assert.ok(prismCss.includes('--polyprism-optical-prism-rim'));
  assert.ok(prismCss.includes(':not([data-polyprism-ui]):not([data-ag-plugin-ui])'));
});

test('Antigravity tokens map --accent, --sidebar-secondary, and --onyx-selected to surface.overlay (not vivid accent)', async () => {
  const tokenMap = JSON.parse(
    await readFile(join(ROOT_DIR, 'hosts', 'antigravity', 'tokens.json'), 'utf8')
  );
  const overlayVars = tokenMap.variables['palette.surface.overlay'] || [];
  const accentVars = [
    ...(tokenMap.variables['palette.accent.primary'] || []),
    ...(tokenMap.variables['palette.accent.hover'] || []),
  ];
  for (const name of ['--accent', '--sidebar-secondary', '--onyx-selected']) {
    assert.ok(overlayVars.includes(name), `Expected ${name} in palette.surface.overlay`);
    assert.equal(accentVars.includes(name), false, `${name} must NOT map to vivid accent colors`);
  }
});

test('compileTheme maps all 19 syntax tokens with !important and forces solid optical mode in safeMode', async () => {
  const theme = JSON.parse(await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8'));
  const tokenMap = JSON.parse(
    await readFile(join(ROOT_DIR, 'hosts', 'antigravity', 'tokens.json'), 'utf8')
  );

  const prism = compileTheme({ theme, tokenMap, opticalMode: 'prism', safeMode: false });
  assert.equal(prism.stats.opticalMode, 'prism');
  assert.equal(prism.stats.unknownTokenRefs.length, 0);
  assert.ok(prism.mainCss.includes('backdrop-filter:'));
  for (const synVar of EXPECTED_SYNTAX_VARS) {
    assert.ok(
      prism.mainCss.includes(`${synVar}:`) && prism.mainCss.includes('!important;'),
      `Expected ${synVar} to be mapped with !important`
    );
  }

  const safe = compileTheme({ theme, tokenMap, opticalMode: 'prism', safeMode: true });
  assert.equal(safe.stats.opticalMode, 'solid');
  assert.equal(safe.mainCss.includes('backdrop-filter:'), false);
  assert.ok(safe.mainCss.includes('/* Polyprism optical: solid */'));
});
