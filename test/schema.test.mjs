import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditThemeContrast, contrastRatio, parseColor, validateTheme } from '../core/schema.mjs';
import { loadThemeById } from '../core/themes.mjs';

const ROOT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUILTIN_IDS = ['nebula', 'aurora', 'glade', 'mist'];

test('all built-in themes pass schema validation and WCAG 2.1 AA contrast', async () => {
  for (const id of BUILTIN_IDS) {
    const raw = await readFile(join(ROOT_DIR, 'themes', `${id}.json`), 'utf8');
    const theme = JSON.parse(raw);

    const schemaResult = validateTheme(theme);
    assert.equal(schemaResult.ok, true, `${id} schema errors: ${schemaResult.errors.join('; ')}`);

    const wcagResult = auditThemeContrast(theme);
    assert.equal(
      wcagResult.ok,
      true,
      `${id} failed WCAG checks: ${wcagResult.checks
        .filter((c) => !c.pass)
        .map((c) => `${c.pair}=${c.ratio}`)
        .join(', ')}`
    );
  }
});

test('validateTheme rejects missing fields and invalid appearance/colors', () => {
  const res = validateTheme({ id: 'Bad Id', appearance: 'sepia' });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.includes('appearance')));
  assert.ok(res.errors.some((e) => e.includes('"id"')));
  assert.ok(res.errors.some((e) => e.includes('palette.surface.base')));
});

test('auditThemeContrast detects low-contrast color pairs', async () => {
  const raw = await readFile(join(ROOT_DIR, 'themes', 'nebula.json'), 'utf8');
  const broken = JSON.parse(raw);
  broken.palette.text.primary = '#151B26';

  const audit = auditThemeContrast(broken);
  assert.equal(audit.ok, false);
  const primaryCheck = audit.checks.find((c) => c.pair === 'text.primary / surface.base');
  assert.ok(primaryCheck);
  assert.equal(primaryCheck.pass, false);
  assert.ok(primaryCheck.ratio < 4.5);

  // Also ensure unreadable text.primary / surface.overlay is caught (mist regression guard)
  const badOverlay = JSON.parse(raw);
  badOverlay.palette.surface.overlay = '#E2E8F0';
  const overlayAudit = auditThemeContrast(badOverlay);
  assert.equal(overlayAudit.ok, false);
  const overlayCheck = overlayAudit.checks.find((c) => c.pair === 'text.primary / surface.overlay');
  assert.ok(overlayCheck);
  assert.equal(overlayCheck.pass, false);
});

test('parseColor and contrastRatio support hex and rgba values', () => {
  const parsed = parseColor('rgba(255, 255, 255, 0.5)');
  assert.equal(parsed.r, 255);
  assert.equal(parsed.a, 0.5);
  const ratio = contrastRatio('#FFFFFF', '#000000');
  assert.equal(Math.round(ratio * 100) / 100, 21);
});

test('loadThemeById loads built-in themes cleanly', async () => {
  const nebulaLoaded = await loadThemeById('nebula', { rootDir: ROOT_DIR });
  assert.equal(nebulaLoaded.theme.id, 'nebula');
  const mistLoaded = await loadThemeById('mist', { rootDir: ROOT_DIR });
  assert.equal(mistLoaded.theme.id, 'mist');
  const auroraLoaded = await loadThemeById('aurora', { rootDir: ROOT_DIR });
  assert.equal(auroraLoaded.theme.id, 'aurora');
  const gladeLoaded = await loadThemeById('glade', { rootDir: ROOT_DIR });
  assert.equal(gladeLoaded.theme.id, 'glade');
});
