#!/usr/bin/env node
/**
 * Loopback-only HTTP server and Antigravity Sidecar for Polyprism Theme Studio.
 * @module sidecars/studio/server
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runRollback,
  runThemeBackdrop,
  runThemeBeam,
  runThemeBoot,
  runThemeHome,
  runThemeLocale,
  runThemeMotion,
  runThemeOptical,
  runThemeUse,
  runThemeWallpaper,
  runVerify,
} from '../../cli/lifecycle.mjs';
import { importVsCodeTheme } from '../../core/import-vscode.mjs';
import { listMediaPacks } from '../../core/media-packs.mjs';
import { createMediaRequestHandler } from '../../core/media-server.mjs';
import { auditThemeContrast, validateTheme } from '../../core/schema.mjs';
import { getUserPaths, listSnapshots, loadConfig } from '../../core/state.mjs';
import { loadAllThemes } from '../../core/themes.mjs';
import { startThemeWatcher } from '../../core/watcher.mjs';
import { antigravityAdapter } from '../../hosts/antigravity/adapter.mjs';
import { renderStudioHtml } from './ui.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const MAX_BODY_BYTES = 2 * 1024 * 1024;

/**
 * Parse JSON request body with a hard size limit.
 * @param {import('node:http').IncomingMessage} req
 * @returns {Promise<Record<string, any>>}
 */
async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body exceeds 2 MB limit.'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON request body.'), { statusCode: 400 });
  }
}

/**
 * Send a JSON response cleanly.
 * @param {import('node:http').ServerResponse} res
 * @param {number} statusCode
 * @param {unknown} payload
 */
function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * Start the Polyprism Sidecar Theme Studio HTTP server bound strictly to loopback.
 * @param {{
 *   port?: number,
 *   host?: string,
 *   userDir?: string,
 *   rootDir?: string,
 *   noInject?: boolean,
 *   watch?: boolean,
 *   adapter?: import('../../core/types.mjs').HostAdapter
 * }} [options]
 */
export async function createStudioServer({
  port = 0,
  host = '127.0.0.1',
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  noInject = false,
  watch = false,
  adapter = antigravityAdapter,
} = {}) {
  if (!ALLOWED_LOOPBACK_HOSTS.has(host)) {
    throw new Error(`Refusing non-loopback bind host "${host}". Only loopback hosts are allowed.`);
  }

  const resolvedRootDir = resolve(rootDir);
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths().userDir;
  const handleMedia = createMediaRequestHandler({
    userDir: resolvedUserDir,
    rootDir: resolvedRootDir,
  });
  let watcher = null;

  if (watch) {
    watcher = startThemeWatcher({
      userDir: resolvedUserDir,
      rootDir: resolvedRootDir,
      onChange: async () => {
        if (noInject) return;
        const { config } = await loadConfig(resolvedUserDir);
        if (!config.activeTheme) return;
        await runThemeUse({
          themeId: config.activeTheme,
          safeMode: Boolean(config.safeMode),
          noInject: false,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
      },
    });
  }

  const server = createServer(async (req, res) => {
    const urlPath = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const method = req.method || 'GET';

    try {
      if (await handleMedia(req, res)) {
        return;
      }

      if (method === 'GET' && urlPath === '/') {
        const html = renderStudioHtml();
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(html);
        return;
      }

      if (method === 'GET' && urlPath === '/api/health') {
        const address = server.address();
        const boundPort = typeof address === 'object' && address ? address.port : port;
        sendJson(res, 200, {
          ok: true,
          host: adapter.id,
          watcherActive: Boolean(watcher),
          port: boundPort,
        });
        return;
      }

      if (method === 'GET' && urlPath === '/api/state') {
        const [{ exists, config }, snapshots, env] = await Promise.all([
          loadConfig(resolvedUserDir),
          listSnapshots(resolvedUserDir),
          adapter.detectEnvironment(),
        ]);
        sendJson(res, 200, {
          configExists: exists,
          config,
          snapshots,
          environment: {
            hostId: env.hostId,
            platform: env.platform,
            cdpReady: env.cdpEndpoint.ok,
            cdpReason: env.cdpEndpoint.reason ?? null,
            shortcutCount: env.shortcuts.length,
            siblingPlugins: env.siblingPlugins,
          },
        });
        return;
      }

      if (method === 'GET' && urlPath === '/api/themes') {
        const items = await loadAllThemes({ rootDir: resolvedRootDir, userDir: resolvedUserDir });
        const themes = items.map((item) => {
          const schema = validateTheme(item.theme);
          const wcag = schema.ok ? auditThemeContrast(item.theme) : { ok: false, checks: [] };
          return {
            source: item.source,
            theme: item.theme,
            schema,
            wcag,
          };
        });
        sendJson(res, 200, { themes });
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/use') {
        const body = await readJsonBody(req);
        const result = await runThemeUse({
          themeId: body.themeId,
          safeMode: typeof body.safeMode === 'boolean' ? body.safeMode : undefined,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/motion') {
        const body = await readJsonBody(req);
        const result = await runThemeMotion({
          level: body.level,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/optical') {
        const body = await readJsonBody(req);
        const result = await runThemeOptical({
          mode: body.mode,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/backdrop') {
        const body = await readJsonBody(req);
        const result = await runThemeBackdrop({
          mode: body.mode,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/beam') {
        const body = await readJsonBody(req);
        const result = await runThemeBeam({
          mode: body.mode,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'GET' && urlPath === '/api/media/packs') {
        const packs = await listMediaPacks({ userDir: resolvedUserDir, rootDir: resolvedRootDir });
        sendJson(res, 200, { packs });
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/wallpaper') {
        const body = await readJsonBody(req);
        const result = await runThemeWallpaper({
          mode: body.mode,
          pack: body.pack,
          filePath: body.filePath,
          opacity: body.opacity,
          blur: body.blur,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/boot') {
        const body = await readJsonBody(req);
        const action = body.replay ? 'replay' : body.enabled === false ? 'off' : 'on';
        const result = await runThemeBoot({
          action,
          pack: body.pack,
          volume: body.volume,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/home') {
        const body = await readJsonBody(req);
        const result = await runThemeHome({
          enabled: body.enabled,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/locale') {
        const body = await readJsonBody(req);
        const result = await runThemeLocale({
          locale: body.locale,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/theme/import-vscode') {
        const body = await readJsonBody(req);
        if (typeof body.content !== 'string' || !body.content.trim()) {
          sendJson(res, 400, { error: 'Missing VS Code theme JSON/JSONC "content".' });
          return;
        }
        const imported = importVsCodeTheme(body.content, {
          id: body.id,
          name: body.name,
          autoFixContrast: body.autoFixContrast !== false,
        });
        let savedPath = null;
        if (body.save) {
          const paths = getUserPaths(resolvedUserDir);
          await mkdir(paths.themesDir, { recursive: true });
          savedPath = join(paths.themesDir, `${imported.theme.id}.json`);
          await writeFile(savedPath, `${JSON.stringify(imported.theme, null, 2)}\n`, 'utf8');
        }
        sendJson(res, 200, { ...imported, savedPath });
        return;
      }

      if (method === 'POST' && urlPath === '/api/verify') {
        const body = await readJsonBody(req);
        const result = await runVerify({
          safeMode: Boolean(body.safeMode),
          live: !noInject && body.offline !== true,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && urlPath === '/api/rollback') {
        const body = await readJsonBody(req);
        const result = await runRollback({
          snapshotId: body.snapshotId,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
        sendJson(res, 200, result);
        return;
      }

      sendJson(res, 404, { error: `Not found: ${method} ${urlPath}` });
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'statusCode' in err
          ? Number(/** @type {{ statusCode: number }} */ (err).statusCode)
          : 400;
      sendJson(res, code, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise((resolveListen, rejectListen) => {
    const onError = (err) => rejectListen(err);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.removeListener('error', onError);
      resolveListen();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const displayHost = host.includes(':') ? `[${host}]` : host;
  const url = `http://${displayHost}:${actualPort}`;

  return {
    server,
    port: actualPort,
    url,
    watcherActive: Boolean(watcher),
    async close() {
      if (watcher) {
        watcher.close();
        watcher = null;
      }
      await new Promise((resolveClose) => {
        server.close(() => resolveClose());
      });
    },
  };
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const port = Number.parseInt(process.env.POLYPRISM_STUDIO_PORT || '47119', 10);
  const studio = await createStudioServer({ port, watch: true });
  console.log(`Polyprism Studio listening at ${studio.url}`);
  const shutdown = async () => {
    await studio.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
