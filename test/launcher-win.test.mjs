import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import {
  inspectShortcut,
  patchShortcuts,
  restoreShortcuts,
  sha256File,
  verifyBackupManifest,
} from '../hosts/antigravity/launcher-win.mjs';

const execFileAsync = promisify(execFile);

/**
 * Create a real temporary `.lnk` file inside `os.tmpdir()`.
 */
async function createTempShortcut(lnkPath, targetPath, args = '') {
  const psScript = `
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($env:TEST_LNK_PATH)
$sc.TargetPath = $env:TEST_LNK_TARGET
$sc.Arguments = $env:TEST_LNK_ARGS
$sc.Save()
`;
  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    env: {
      ...process.env,
      TEST_LNK_PATH: lnkPath,
      TEST_LNK_TARGET: targetPath,
      TEST_LNK_ARGS: args,
    },
    windowsHide: true,
  });
}

const isWindows = process.platform === 'win32';

test('Windows .lnk byte-exact backup, idempotent patch, verify, and bit-for-bit restore', { skip: !isWindows }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-lnk-'));
  const backupDir = join(dir, 'backups');
  const plainLnk = join(dir, 'PlainApp.lnk');
  const preConfiguredLnk = join(dir, 'PreConfigured.lnk');
  const fakeExe = process.execPath;

  try {
    await createTempShortcut(plainLnk, fakeExe, '--existing-flag');
    await createTempShortcut(preConfiguredLnk, fakeExe, '--remote-debugging-port=0');

    const originalPlainSha = await sha256File(plainLnk);
    const originalPreSha = await sha256File(preConfiguredLnk);

    const inspected = await inspectShortcut(plainLnk);
    assert.equal(inspected.hasDebugFlag, false);
    assert.equal(inspected.arguments, '--existing-flag');

    // Patch both shortcuts: plain should be backed up & patched; preConfigured should be skipped
    const patch1 = await patchShortcuts({
      shortcutPaths: [plainLnk, preConfiguredLnk],
      backupDir,
    });
    assert.equal(patch1.results[0].status, 'patched');
    assert.equal(patch1.results[1].status, 'already_configured');

    const afterPatchInfo = await inspectShortcut(plainLnk);
    assert.equal(afterPatchInfo.hasDebugFlag, true);
    assert.ok(afterPatchInfo.arguments.includes('--existing-flag'));
    assert.ok(afterPatchInfo.arguments.includes('--remote-debugging-port=0'));

    // Second patch run must be idempotent
    const patch2 = await patchShortcuts({
      shortcutPaths: [plainLnk, preConfiguredLnk],
      backupDir,
    });
    assert.equal(patch2.results[0].status, 'already_configured');
    assert.equal(patch2.results[1].status, 'already_configured');

    // Verify backup manifest integrity
    const manifestCheck = await verifyBackupManifest({ backupDir });
    assert.equal(manifestCheck.ok, true);
    assert.equal(manifestCheck.count, 1);

    // Restore shortcuts and verify exact SHA-256 byte equality
    const restored = await restoreShortcuts({ backupDir });
    assert.equal(restored.restored.length, 1);
    assert.equal(restored.skipped.length, 0);

    const finalPlainSha = await sha256File(plainLnk);
    const finalPreSha = await sha256File(preConfiguredLnk);
    assert.equal(finalPlainSha, originalPlainSha);
    assert.equal(finalPreSha, originalPreSha);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
