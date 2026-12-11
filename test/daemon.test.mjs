import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  computeStateFingerprint,
  createAutoInjectDaemon,
  getDaemonStatus,
  stopDaemon,
} from '../core/daemon.mjs';
import { getUserPaths, loadConfig, saveConfig } from '../core/state.mjs';

test('computeStateFingerprint detects config and customCss edits deterministically', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-daemon-fp-'));
  try {
    await saveConfig(userDir, { activeTheme: 'nebula' });
    const fp1 = await computeStateFingerprint({ userDir });
    const fp2 = await computeStateFingerprint({ userDir });
    assert.equal(fp1.fingerprint, fp2.fingerprint);
    assert.equal(fp1.activeTheme, 'nebula');

    await saveConfig(userDir, { activeTheme: 'aurora' });
    const fp3 = await computeStateFingerprint({ userDir });
    assert.notEqual(fp3.fingerprint, fp1.fingerprint);
    assert.equal(fp3.activeTheme, 'aurora');
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});

test('createAutoInjectDaemon.runOnce injects only new or stale-fingerprint targets', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-daemon-run-'));
  try {
    await saveConfig(userDir, { activeTheme: 'nebula' });

    const injectCalls = [];
    let targets = [
      { id: 't1', type: 'page', title: 'Main', url: 'vscode-file://app/main.html' },
    ];

    const mockAdapter = {
      id: 'antigravity',
      name: 'Antigravity',
      async detectEnvironment() {
        return {
          hostId: 'antigravity',
          platform: process.platform,
          userDataDir: userDir,
          userDataExists: true,
          executablePath: null,
          cdpEndpoint: { ok: true, port: 57494, filePath: '' },
          shortcuts: [],
          siblingPlugins: [],
        };
      },
      filterTargets: (all) => all,
    };

    const daemon = createAutoInjectDaemon({
      userDir,
      adapter: /** @type {any} */ (mockAdapter),
      listCdpTargets: async () => targets,
      onInject: async ({ target, port, fingerprint }) => {
        injectCalls.push({ id: target.id, port, fingerprint });
      },
    });

    // Tick 1: injects t1
    const r1 = await daemon.runOnce();
    assert.equal(r1.injected, 1);
    assert.equal(r1.skipped, 0);
    assert.equal(injectCalls.length, 1);

    // Tick 2: same target & same fingerprint -> skipped
    const r2 = await daemon.runOnce();
    assert.equal(r2.injected, 0);
    assert.equal(r2.skipped, 1);
    assert.equal(injectCalls.length, 1);

    // Tick 3: new target t2 appears -> only t2 injected
    targets = [
      { id: 't1', type: 'page', title: 'Main', url: 'vscode-file://app/main.html' },
      { id: 't2', type: 'page', title: 'Modal', url: 'vscode-file://app/modal.html' },
    ];
    const r3 = await daemon.runOnce();
    assert.equal(r3.injected, 1);
    assert.equal(r3.skipped, 1);
    assert.equal(injectCalls.length, 2);
    assert.equal(injectCalls[1].id, 't2');

    // Tick 4: config changes -> both targets re-injected
    await saveConfig(userDir, { activeTheme: 'glade' });
    const r4 = await daemon.runOnce();
    assert.equal(r4.injected, 2);
    assert.equal(r4.skipped, 0);
    assert.equal(injectCalls.length, 4);
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});

test('getDaemonStatus and stopDaemon handle missing and stale PIDs cleanly', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-daemon-pid-'));
  try {
    const empty = await getDaemonStatus(userDir);
    assert.equal(empty.running, false);
    assert.equal(empty.pid, null);

    // Write a non-existent PID
    const { daemonPidPath } = getUserPaths(userDir);
    await writeFile(daemonPidPath, '9999999\n', 'utf8');
    const stale = await getDaemonStatus(userDir);
    assert.equal(stale.running, false);
    assert.equal(stale.stalePid, 9999999);

    const stopped = await stopDaemon(userDir);
    assert.equal(stopped.ok, true);
    assert.equal(stopped.stopped, false);
    assert.equal(stopped.staleCleaned, true);
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});

test('unified daemon media+config gateway persists safe patches, rejects non-loopback origin, and avoids redundant re-inject', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-daemon-gw-'));
  let injectCount = 0;
  const mockAdapter = {
    id: 'antigravity',
    name: 'Antigravity',
    async detectEnvironment() {
      return {
        hostId: 'antigravity',
        platform: process.platform,
        userDataDir: userDir,
        userDataExists: true,
        executablePath: null,
        cdpEndpoint: { ok: true, port: 57494, filePath: '' },
        shortcuts: [],
        siblingPlugins: [],
      };
    },
    filterTargets: (all) => all,
  };

  const daemon = createAutoInjectDaemon({
    userDir,
    adapter: /** @type {any} */ (mockAdapter),
    mediaPort: 0,
    enableMediaServer: true,
    pollIntervalMs: 60000,
    listCdpTargets: async () => [
      { id: 't1', type: 'page', title: 'Main', url: 'https://127.0.0.1/main' },
    ],
    onInject: async () => {
      injectCount += 1;
    },
  });

  try {
    await saveConfig(userDir, { activeTheme: 'nebula' });
    await daemon.start();
    const baseUrl = daemon.getMediaUrl();
    assert.ok(baseUrl && baseUrl.startsWith('http://127.0.0.1:'));
    assert.equal(injectCount, 1);

    // 1. GET /api/config returns current config
    const getRes = await fetch(`${baseUrl}/api/config`);
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    assert.equal(getBody.ok, true);
    assert.equal(getBody.config.activeTheme, 'nebula');

    // 2. Non-loopback Origin is rejected with 403
    const badOriginRes = await fetch(`${baseUrl}/api/config/patch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ activeTheme: 'mist' }),
    });
    assert.equal(badOriginRes.status, 403);

    // 3. Valid loopback patch persists safe fields, strips disallowed fields, and updates fingerprint
    const patchRes = await fetch(`${baseUrl}/api/config/patch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://127.0.0.1:57783',
      },
      body: JSON.stringify({
        activeTheme: 'mist',
        followSystem: true,
        lightTheme: 'glade',
        darkTheme: 'aurora',
        wallpaperScrim: 0.25,
        wallpaperCustomPath: 'C:\\Windows\\System32\\calc.exe',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.ok, true);
    assert.equal(patchBody.config.activeTheme, 'mist');
    assert.equal(patchBody.config.followSystem, true);
    assert.equal(patchBody.config.lightTheme, 'glade');
    assert.equal(patchBody.config.darkTheme, 'aurora');
    assert.equal(patchBody.config.wallpaperScrim, 0.25);
    assert.equal(patchBody.config.wallpaperCustomPath, null);

    const diskCfg = (await loadConfig(userDir)).config;
    assert.equal(diskCfg.activeTheme, 'mist');
    assert.equal(diskCfg.wallpaperScrim, 0.25);
    assert.equal(diskCfg.wallpaperCustomPath, null);

    // 4. Next runOnce() skips redundant re-injection of the single initiating window
    const nextRun = await daemon.runOnce();
    assert.equal(nextRun.injected, 0);
    assert.equal(nextRun.skipped, 1);
    assert.equal(injectCount, 1);
  } finally {
    await daemon.stop();
    await rm(userDir, { recursive: true, force: true });
  }
});
