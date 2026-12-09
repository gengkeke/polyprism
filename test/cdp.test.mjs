import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parseDevToolsActivePort, readDevToolsActivePort, selectPageTargets } from '../core/cdp.mjs';

test('parseDevToolsActivePort parses valid content and rejects malformed inputs', () => {
  const parsed = parseDevToolsActivePort('57494\r\n/devtools/browser/abc-123\r\n');
  assert.deepEqual(parsed, {
    port: 57494,
    wsPath: '/devtools/browser/abc-123',
  });

  assert.throws(() => parseDevToolsActivePort('57494'), /Malformed DevToolsActivePort/);
  assert.throws(() => parseDevToolsActivePort('not-a-port\n/devtools/browser/1'), /port/);
  assert.throws(() => parseDevToolsActivePort('9222\nno-leading-slash'), /wsPath/);
});

test('readDevToolsActivePort returns missing_opt_in_flag when file is absent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'polyprism-cdp-'));
  try {
    const missing = await readDevToolsActivePort(dir);
    assert.equal(missing.ok, false);
    assert.equal(missing.reason, 'missing_opt_in_flag');

    await writeFile(join(dir, 'DevToolsActivePort'), '9333\n/devtools/browser/test\n', 'utf8');
    const found = await readDevToolsActivePort(dir);
    assert.equal(found.ok, true);
    assert.equal(found.port, 9333);
    assert.equal(found.browserWsUrl, 'ws://127.0.0.1:9333/devtools/browser/test');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('selectPageTargets filters non-page and internal DevTools targets', () => {
  const targets = [
    { id: '1', type: 'page', title: 'App', url: 'https://127.0.0.1:5000/', webSocketDebuggerUrl: 'ws://127.0.0.1/1' },
    { id: '2', type: 'page', title: 'DevTools', url: 'devtools://devtools/bundled/inspector.html', webSocketDebuggerUrl: 'ws://127.0.0.1/2' },
    { id: '3', type: 'background_page', title: 'BG', url: 'https://127.0.0.1:5000/bg', webSocketDebuggerUrl: 'ws://127.0.0.1/3' },
    { id: '4', type: 'page', title: 'NoWS', url: 'https://127.0.0.1:5000/nows' },
  ];

  const selected = selectPageTargets(targets);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].id, '1');
});
