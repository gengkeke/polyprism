import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  appendFlagToExecLine,
  inspectDesktopEntry,
  patchDesktopEntries,
  restoreDesktopEntries,
  verifyLinuxBackupManifest,
} from '../hosts/antigravity/launcher-linux.mjs';
import {
  createMacWrapper,
  inspectMacWrapper,
  restoreMacWrappers,
  verifyMacBackupManifest,
} from '../hosts/antigravity/launcher-mac.mjs';

test('macOS wrapper bundle creates launch script with CDP flag and removes cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-mac-'));
  const wrapperDir = join(dir, 'Applications');
  const backupDir = join(dir, 'backups');

  try {
    const created = await createMacWrapper({
      wrapperDir,
      targetApp: '/Applications/Antigravity.app',
      backupDir,
    });
    assert.equal(created.results[0].status, 'created');

    const inspected = await inspectMacWrapper({ wrapperDir });
    assert.equal(inspected.exists, true);
    assert.equal(inspected.hasDebugFlag, true);
    const scriptText = await readFile(inspected.launchScriptPath, 'utf8');
    assert.ok(scriptText.includes('--remote-debugging-port=0'));

    const idempotent = await createMacWrapper({ wrapperDir, backupDir });
    assert.equal(idempotent.results[0].status, 'already_configured');

    const verified = await verifyMacBackupManifest({ backupDir });
    assert.equal(verified.ok, true);
    assert.equal(verified.count, 1);

    const restored = await restoreMacWrappers({ backupDir });
    assert.equal(restored.restored.length, 1);
    const afterInspect = await inspectMacWrapper({ wrapperDir });
    assert.equal(afterInspect.exists, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Linux .desktop patching preserves %U field codes, is idempotent, and restores exact bytes', async () => {
  assert.equal(
    appendFlagToExecLine('/usr/bin/antigravity %U'),
    '/usr/bin/antigravity --remote-debugging-port=0 %U'
  );

  const dir = await mkdtemp(join(tmpdir(), 'polyprism-linux-'));
  const backupDir = join(dir, 'backups');
  const desktopPath = join(dir, 'antigravity.desktop');
  const originalContent = [
    '[Desktop Entry]',
    'Name=Antigravity',
    'Exec=/usr/bin/antigravity %U',
    'Type=Application',
    '',
  ].join('\n');

  try {
    await writeFile(desktopPath, originalContent, 'utf8');
    const originalSha = createHash('sha256').update(await readFile(desktopPath)).digest('hex');

    const patch1 = await patchDesktopEntries({
      desktopPaths: [desktopPath],
      backupDir,
    });
    assert.equal(patch1.results[0].status, 'patched');

    const info = await inspectDesktopEntry(desktopPath);
    assert.equal(info.hasDebugFlag, true);
    assert.equal(info.exec, '/usr/bin/antigravity --remote-debugging-port=0 %U');

    const patch2 = await patchDesktopEntries({
      desktopPaths: [desktopPath],
      backupDir,
    });
    assert.equal(patch2.results[0].status, 'already_configured');

    const manifestCheck = await verifyLinuxBackupManifest({ backupDir });
    assert.equal(manifestCheck.ok, true);
    assert.equal(manifestCheck.count, 1);

    const restored = await restoreDesktopEntries({ backupDir });
    assert.equal(restored.restored.length, 1);
    const restoredSha = createHash('sha256').update(await readFile(desktopPath)).digest('hex');
    assert.equal(restoredSha, originalSha);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
