import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createStudioServer } from '../sidecars/studio/server.mjs';

test('createStudioServer rejects non-loopback hosts and serves full Theme Studio API cleanly', async () => {
  await assert.rejects(
    () => createStudioServer({ host: '0.0.0.0', noInject: true }),
    /loopback/i
  );

  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-studio-'));
  const studio = await createStudioServer({
    port: 0,
    host: '127.0.0.1',
    userDir,
    noInject: true,
    watch: true,
  });

  try {
    // 1. HTML UI
    const uiRes = await fetch(`${studio.url}/`);
    assert.equal(uiRes.status, 200);
    const html = await uiRes.text();
    assert.ok(html.includes('Polyprism Theme Studio'));

    // 2. Health & Themes
    const health = await (await fetch(`${studio.url}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.watcherActive, true);

    const themesData = await (await fetch(`${studio.url}/api/themes`)).json();
    assert.ok(themesData.themes.length >= 4);

    // 3. Apply theme & motion
    const useRes = await (
      await fetch(`${studio.url}/api/theme/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ themeId: 'ember' }),
      })
    ).json();
    assert.equal(useRes.ok, true);
    assert.equal(useRes.activeTheme, 'ember');

    const motionRes = await (
      await fetch(`${studio.url}/api/theme/motion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ level: 'expressive' }),
      })
    ).json();
    assert.equal(motionRes.ok, true);
    assert.equal(motionRes.motionLevel, 'expressive');

    // 4. Import & save VS Code theme
    const importRes = await (
      await fetch(`${studio.url}/api/theme/import-vscode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: JSON.stringify({
            name: 'Studio Midnight',
            type: 'dark',
            colors: {
              'editor.background': '#10141C',
              'editor.foreground': '#EEF2F8',
              'button.background': '#38BDF8',
            },
          }),
          save: true,
        }),
      })
    ).json();
    assert.equal(importRes.theme.id, 'studio-midnight');
    assert.ok(importRes.savedPath);
    const savedRaw = await readFile(importRes.savedPath, 'utf8');
    assert.ok(savedRaw.includes('"studio-midnight"'));

    // 5. Verify offline state passes
    const verifyRes = await (
      await fetch(`${studio.url}/api/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offline: true }),
      })
    ).json();
    assert.equal(verifyRes.ok, true);
    assert.equal(verifyRes.activeTheme, 'ember');
    assert.equal(verifyRes.motionLevel, 'expressive');
  } finally {
    await studio.close();
    await rm(userDir, { recursive: true, force: true });
  }
});
