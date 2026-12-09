import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  runInstall,
  runRollback,
  runThemeUse,
  runUninstall,
  runUpgrade,
  runVerify,
} from '../cli/lifecycle.mjs';
import { getUserPaths } from '../core/state.mjs';

test('lifecycle end-to-end: install -> theme use -> verify -> upgrade -> rollback -> uninstall', async () => {
  const userDir = await mkdtemp(join(tmpdir(), 'polyprism-lifecycle-'));
  const paths = getUserPaths(userDir);

  try {
    // Seed existing user CSS rule to verify preservation throughout entire lifecycle
    await writeFile(paths.customCssPath, '.my-custom-user-rule { opacity: 0.99; }\n', 'utf8');

    // 1. Install
    const installed = await runInstall({
      themeId: 'ink',
      noLauncher: true,
      noInject: true,
      userDir,
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.themeId, 'ink');
    assert.equal(installed.wcagPass, true);

    // 2. Switch theme to ember
    const switched = await runThemeUse({
      themeId: 'ember',
      noInject: true,
      userDir,
    });
    assert.equal(switched.activeTheme, 'ember');

    // 3. Offline verify passes
    const verified = await runVerify({ live: false, userDir });
    assert.equal(verified.ok, true);
    assert.equal(verified.activeTheme, 'ember');
    assert.equal(verified.customCssCheck.ok, true);

    // 4. Upgrade creates a snapshot of ember
    const upgraded = await runUpgrade({ noInject: true, userDir });
    assert.equal(upgraded.ok, true);
    assert.ok(upgraded.snapshotId);

    // 5. Switch to frost, then roll back to snapshot (ember)
    await runThemeUse({ themeId: 'frost', noInject: true, userDir });
    const rolledBack = await runRollback({
      snapshotId: upgraded.snapshotId,
      noInject: true,
      userDir,
    });
    assert.equal(rolledBack.activeTheme, 'ember');

    // 6. Uninstall without purge preserves user CSS rule while stripping Polyprism marker block
    await runUninstall({ purgeUser: false, noInject: true, userDir });
    const cssAfterUninstall = await readFile(paths.customCssPath, 'utf8');
    assert.ok(cssAfterUninstall.includes('.my-custom-user-rule { opacity: 0.99; }'));
    assert.equal(cssAfterUninstall.includes('__POLYPRISM_START__'), false);

    // 7. Uninstall with purgeUser removes config & custom.css cleanly
    await runUninstall({ purgeUser: true, noInject: true, userDir });
    await assert.rejects(() => access(paths.configPath));
    await assert.rejects(() => access(paths.customCssPath));
  } finally {
    await rm(userDir, { recursive: true, force: true });
  }
});
