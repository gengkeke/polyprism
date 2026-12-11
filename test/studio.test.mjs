import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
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
    // 1. HTML UI & Sidecar view routes (/pane, /global, /preload.js)
    const uiRes = await fetch(`${studio.url}/`);
    assert.equal(uiRes.status, 200);
    const html = await uiRes.text();
    assert.ok(html.includes('多棱镜外观设置'));
    assert.ok(html.includes('多棱镜外观'));
    assert.ok(html.includes('/preload.js'));
    assert.ok(html.includes('window.sidecar'));
    assert.ok(html.includes('pp-set-row'));
    assert.ok(html.includes('pp-chip'));
    assert.ok(html.includes('pp-seg'));
    assert.ok(html.includes('pp-sliders'));
    assert.equal(html.includes('innerHTML'), false);

    const paneRes = await fetch(`${studio.url}/pane`);
    assert.equal(paneRes.status, 200);
    const globalRes = await fetch(`${studio.url}/global`);
    assert.equal(globalRes.status, 200);
    const preloadRes = await fetch(`${studio.url}/preload.js`);
    assert.equal(preloadRes.status, 200);
    assert.ok((await preloadRes.text()).includes('preload'));

    // 2. Health & Themes
    const health = await (await fetch(`${studio.url}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.watcherActive, true);

    const themesData = await (await fetch(`${studio.url}/api/themes`)).json();
    assert.ok(themesData.themes.length >= 4);

    // 3. Apply theme, backdrop, vial & motion
    const useRes = await (
      await fetch(`${studio.url}/api/theme/use`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ themeId: 'aurora' }),
      })
    ).json();
    assert.equal(useRes.ok, true);
    assert.equal(useRes.activeTheme, 'aurora');

    const backdropRes = await (
      await fetch(`${studio.url}/api/theme/backdrop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'starfield' }),
      })
    ).json();
    assert.equal(backdropRes.ok, true);
    assert.equal(backdropRes.backdropMode, 'starfield');

    const beamRes = await (
      await fetch(`${studio.url}/api/theme/beam`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'active' }),
      })
    ).json();
    assert.equal(beamRes.ok, true);
    assert.equal(beamRes.beamMode, 'active');

    const motionRes = await (
      await fetch(`${studio.url}/api/theme/motion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ level: 'expressive' }),
      })
    ).json();
    assert.equal(motionRes.ok, true);
    assert.equal(motionRes.motionLevel, 'expressive');

    const wpRes = await (
      await fetch(`${studio.url}/api/theme/wallpaper`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'video', pack: 'gemini', opacity: 0.6, blur: 2 }),
      })
    ).json();
    assert.equal(wpRes.ok, true);
    assert.equal(wpRes.wallpaperMode, 'video');
    assert.equal(wpRes.wallpaperPack, 'gemini');
    assert.equal(wpRes.wallpaperOpacity, 0.6);
    assert.equal(wpRes.wallpaperBlur, 2);

    const bootRes = await (
      await fetch(`${studio.url}/api/theme/boot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true, pack: 'gemini', volume: 0.7 }),
      })
    ).json();
    assert.equal(bootRes.ok, true);
    assert.equal(bootRes.bootEnabled, true);

    const packsRes = await (await fetch(`${studio.url}/api/media/packs`)).json();
    assert.ok(Array.isArray(packsRes.packs));
    assert.ok(packsRes.packs.some((p) => p.id === 'gemini'));

    const homeRes = await (
      await fetch(`${studio.url}/api/theme/home`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      })
    ).json();
    assert.equal(homeRes.ok, true);
    assert.equal(homeRes.homeEnhance, false);

    const localeRes = await (
      await fetch(`${studio.url}/api/theme/locale`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ locale: 'en' }),
      })
    ).json();
    assert.equal(localeRes.ok, true);
    assert.equal(localeRes.locale, 'en');

    // 4. Update wallpaper conversation scrim via API
    const wpScrimRes = await (
      await fetch(`${studio.url}/api/theme/wallpaper`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'image', pack: 'gemini', opacity: 0.9, blur: 0, scrim: 0.35 }),
      })
    ).json();
    assert.equal(wpScrimRes.ok, true);
    assert.equal(wpScrimRes.wallpaperScrim, 0.35);

    const sysRes = await (
      await fetch(`${studio.url}/api/theme/system`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ followSystem: true, lightTheme: 'glade', darkTheme: 'aurora' }),
      })
    ).json();
    assert.equal(sysRes.ok, true);
    assert.equal(sysRes.followSystem, true);
    assert.equal(sysRes.lightTheme, 'glade');
    assert.equal(sysRes.darkTheme, 'aurora');

    // 5. Verify offline state passes
    const verifyRes = await (
      await fetch(`${studio.url}/api/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offline: true }),
      })
    ).json();
    assert.equal(verifyRes.ok, true);
    assert.equal(verifyRes.activeTheme, 'aurora');
    assert.equal(verifyRes.backdropMode, 'starfield');
    assert.equal(verifyRes.beamMode, 'active');
    assert.equal(verifyRes.motionLevel, 'expressive');
  } finally {
    await studio.close();
    await rm(userDir, { recursive: true, force: true });
  }
});
