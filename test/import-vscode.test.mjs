import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { importVsCodeTheme, importVsCodeThemeFile, stripJsonc } from '../core/import-vscode.mjs';
import { auditThemeContrast, validateTheme } from '../core/schema.mjs';

test('stripJsonc removes line/block comments and trailing commas while preserving strings containing // and /*', () => {
  const jsonc = `{
    // line comment
    "name": "http://example.com /* not a comment */",
    /* multi-line
       block comment */
    "colors": {
      "editor.background": "#10141C", // inline comment
    },
  }`;
  const parsed = JSON.parse(stripJsonc(jsonc));
  assert.equal(parsed.name, 'http://example.com /* not a comment */');
  assert.equal(parsed.colors['editor.background'], '#10141C');
});

test('importVsCodeTheme maps dark and light themes and auto-fixes low-contrast pairs to pass WCAG AA', () => {
  const lowContrastDark = `{
    "name": "Low Contrast Night",
    "type": "dark",
    "colors": {
      "editor.background": "#12161F",
      "sideBar.background": "#171C28",
      "editor.foreground": "#303848",
      "descriptionForeground": "#222938",
      "button.background": "#38BDF8",
      "button.foreground": "#30A8DE"
    }
  }`;

  const res = importVsCodeTheme(lowContrastDark, { autoFixContrast: true });
  assert.equal(res.theme.id, 'low-contrast-night');
  assert.equal(res.theme.appearance, 'dark');
  assert.equal(validateTheme(res.theme).ok, true);
  assert.equal(auditThemeContrast(res.theme).ok, true);
  assert.ok(res.adjustments.length >= 2);

  const lightRes = importVsCodeTheme({
    name: 'Clean Daylight',
    type: 'light',
    colors: {
      'editor.background': '#FAFAFA',
      'editor.foreground': '#1F2328',
      'button.background': '#2563EB',
    },
  });
  assert.equal(lightRes.theme.appearance, 'light');
  assert.equal(lightRes.wcag.ok, true);
});

test('importVsCodeThemeFile resolves relative include chains and saves to temp user/themes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-vscode-'));
  const userDir = join(dir, 'user');
  const basePath = join(dir, 'base-theme.json');
  const childPath = join(dir, 'child-theme.jsonc');

  try {
    await writeFile(
      basePath,
      JSON.stringify({
        type: 'dark',
        colors: {
          'editor.background': '#0E141B',
          'editor.foreground': '#E5ECF4',
        },
      }),
      'utf8'
    );
    await writeFile(
      childPath,
      `{
        // Inherit base colors
        "name": "Ocean Override",
        "include": "./base-theme.json",
        "colors": {
          "button.background": "#22D3EE",
        },
      }`,
      'utf8'
    );

    const res = await importVsCodeThemeFile(childPath, {
      save: true,
      userDir,
    });
    assert.equal(res.theme.id, 'ocean-override');
    assert.equal(res.theme.palette.surface.base, '#0E141B');
    assert.equal(res.theme.palette.accent.primary, '#22D3EE');
    assert.ok(res.savedPath);
    const saved = JSON.parse(await readFile(res.savedPath, 'utf8'));
    assert.equal(saved.id, 'ocean-override');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
