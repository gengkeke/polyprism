#!/usr/bin/env node
/**
 * Loopback-only HTTP server and Antigravity Sidecar for Polyprism Theme Studio.
 * @module sidecars/studio/server
 */

import { existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  runRollback,
  runThemeBackdrop,
  runThemeBeam,
  runThemeBoot,
  runThemeHome,
  runThemeLocale,
  runThemeMotion,
  runThemeOptical,
  runThemeSystem,
  runThemeUse,
  runThemeWallpaper,
  runVerify,
} from '../../cli/lifecycle.mjs';
import { listMediaPacks } from '../../core/media-packs.mjs';
import { createMediaRequestHandler } from '../../core/media-server.mjs';
import { auditThemeContrast, validateTheme } from '../../core/schema.mjs';
import { getUserPaths, listSnapshots, loadConfig } from '../../core/state.mjs';
import { loadAllThemes } from '../../core/themes.mjs';
import { startThemeWatcher } from '../../core/watcher.mjs';
import { antigravityAdapter } from '../../hosts/antigravity/adapter.mjs';
import { renderStudioHtml } from './ui.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT_DIR = resolve(HERE, '..', '..');
const ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const STUDIO_PAGES = new Set(['/', '/pane', '/global']);
const NOOP_PRELOAD_JS = '/* standalone noop preload */';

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
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * Build shared Studio API handlers usable by both standalone HTTP and `sidecar_sdk`.
 * @param {{
 *   resolvedRootDir: string,
 *   resolvedUserDir: string,
 *   noInject: boolean,
 *   adapter: import('../../core/types.mjs').HostAdapter,
 *   getPort: () => number | null,
 *   isWatcherActive: () => boolean,
 * }} ctx
 */
function createStudioHandlers({
  resolvedRootDir,
  resolvedUserDir,
  noInject,
  adapter,
  getPort,
  isWatcherActive,
}) {
  return [
    {
      method: 'GET',
      path: '/api/health',
      handler: () => ({
        ok: true,
        host: adapter.id,
        watcherActive: isWatcherActive(),
        port: getPort(),
      }),
    },
    {
      method: 'GET',
      path: '/api/state',
      handler: async () => {
        const [{ exists, config }, snapshots, env] = await Promise.all([
          loadConfig(resolvedUserDir),
          listSnapshots(resolvedUserDir),
          adapter.detectEnvironment(),
        ]);
        return {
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
        };
      },
    },
    {
      method: 'GET',
      path: '/api/themes',
      handler: async () => {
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
        return { themes };
      },
    },
    {
      method: 'POST',
      path: '/api/theme/use',
      handler: async (body = {}) =>
        runThemeUse({
          themeId: body.themeId,
          safeMode: typeof body.safeMode === 'boolean' ? body.safeMode : undefined,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/motion',
      handler: async (body = {}) =>
        runThemeMotion({
          level: body.level,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/optical',
      handler: async (body = {}) =>
        runThemeOptical({
          mode: body.mode,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/backdrop',
      handler: async (body = {}) =>
        runThemeBackdrop({
          mode: body.mode,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/beam',
      handler: async (body = {}) =>
        runThemeBeam({
          mode: body.mode,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'GET',
      path: '/api/media/packs',
      handler: async () => {
        const packs = await listMediaPacks({ userDir: resolvedUserDir, rootDir: resolvedRootDir });
        return { packs };
      },
    },
    {
      method: 'POST',
      path: '/api/theme/wallpaper',
      handler: async (body = {}) =>
        runThemeWallpaper({
          mode: body.mode,
          pack: body.pack,
          filePath: body.filePath,
          opacity: body.opacity,
          blur: body.blur,
          scrim: body.scrim,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/boot',
      handler: async (body = {}) => {
        const action = body.replay ? 'replay' : body.enabled === false ? 'off' : 'on';
        return runThemeBoot({
          action,
          pack: body.pack,
          volume: body.volume,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        });
      },
    },
    {
      method: 'POST',
      path: '/api/theme/home',
      handler: async (body = {}) =>
        runThemeHome({
          enabled: body.enabled,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/locale',
      handler: async (body = {}) =>
        runThemeLocale({
          locale: body.locale,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/theme/system',
      handler: async (body = {}) =>
        runThemeSystem({
          followSystem: typeof body.followSystem === 'boolean' ? body.followSystem : undefined,
          lightTheme: body.lightTheme,
          darkTheme: body.darkTheme,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/verify',
      handler: async (body = {}) =>
        runVerify({
          safeMode: Boolean(body.safeMode),
          live: !noInject && body.offline !== true,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
    {
      method: 'POST',
      path: '/api/rollback',
      handler: async (body = {}) =>
        runRollback({
          snapshotId: body.snapshotId,
          noInject,
          userDir: resolvedUserDir,
          rootDir: resolvedRootDir,
          adapter,
        }),
    },
  ];
}

/**
 * Watch `server.mjs` and `ui.mjs` when running inside Antigravity Sidecar runtime
 * so upgrades trigger a clean exit and host respawn (`restart_policy: "always"`).
 */
function startSidecarCodeReloadWatcher() {
  const watchedFiles = ['server.mjs', 'ui.mjs'].map((file) => join(HERE, file));
  const readSig = () =>
    watchedFiles
      .map((filePath) => {
        try {
          const st = statSync(filePath);
          return `${Math.floor(st.mtimeMs)}:${st.size}`;
        } catch {
          return 'missing';
        }
      })
      .join('|');
  const bootSig = readSig();
  const timer = setInterval(() => {
    const currentSig = readSig();
    if (currentSig === bootSig || currentSig.includes('missing')) return;
    const settled = watchedFiles.every((filePath) => {
      try {
        return Date.now() - statSync(filePath).mtimeMs >= 250;
      } catch {
        return false;
      }
    });
    if (settled) {
      process.exit(0);
    }
  }, 3000);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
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

  let server;
  const routes = createStudioHandlers({
    resolvedRootDir,
    resolvedUserDir,
    noInject,
    adapter,
    getPort: () => {
      const addr = server?.address();
      return typeof addr === 'object' && addr ? addr.port : port;
    },
    isWatcherActive: () => Boolean(watcher),
  });
  const routeMap = new Map(routes.map((r) => [`${r.method} ${r.path}`, r.handler]));

  server = createServer(async (req, res) => {
    const urlPath = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    const method = req.method || 'GET';

    try {
      if (await handleMedia(req, res)) {
        return;
      }

      if (method === 'GET' && STUDIO_PAGES.has(urlPath)) {
        const html = renderStudioHtml();
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(html);
        return;
      }

      if (method === 'GET' && urlPath === '/preload.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(NOOP_PRELOAD_JS);
        return;
      }

      const routeHandler = routeMap.get(`${method} ${urlPath}`);
      if (routeHandler) {
        const body = method === 'POST' ? await readJsonBody(req) : undefined;
        const result = await routeHandler(body);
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

async function loadSidecarSdk(providedSdk) {
  if (providedSdk) return providedSdk;
  try {
    return await import('sidecar_sdk');
  } catch (err) {
    const candidates = [
      join(homedir(), '.gemini', 'config', 'node_modules', 'sidecar_sdk', 'index.mjs'),
      join(homedir(), '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk', 'index.mjs'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return import(pathToFileURL(candidate).href);
      }
    }
    throw err;
  }
}

/**
 * Start Studio in Antigravity Sidecar mode (`sidecar_sdk`) when spawned by the host,
 * or fall back to the standalone loopback HTTP server outside Antigravity.
 * @param {{
 *   rootDir?: string,
 *   userDir?: string,
 *   noInject?: boolean,
 *   adapter?: import('../../core/types.mjs').HostAdapter,
 *   port?: number,
 *   watch?: boolean,
 *   sidecarSdk?: { SidecarApp: any, Response: any },
 * }} [options]
 */
export async function startStudioSidecar({
  rootDir = DEFAULT_ROOT_DIR,
  userDir,
  noInject = false,
  adapter = antigravityAdapter,
  port,
  watch = true,
  sidecarSdk,
} = {}) {
  const isSidecar =
    Boolean(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) && !process.argv.includes('--standalone');

  if (!isSidecar) {
    const fallbackPort = port ?? Number.parseInt(process.env.POLYPRISM_STUDIO_PORT || '47119', 10);
    return createStudioServer({
      port: fallbackPort,
      watch,
      noInject,
      rootDir,
      userDir,
      adapter,
    });
  }

  const resolvedRootDir = resolve(rootDir);
  const resolvedUserDir = userDir ? resolve(userDir) : getUserPaths(join(resolvedRootDir, 'user')).userDir;
  const codeReloadTimer = startSidecarCodeReloadWatcher();
  const { SidecarApp, Response } = await loadSidecarSdk(sidecarSdk);
  const app = new SidecarApp();

  for (const pagePath of STUDIO_PAGES) {
    app.page(pagePath, () => renderStudioHtml());
  }

  const routes = createStudioHandlers({
    resolvedRootDir,
    resolvedUserDir,
    noInject,
    adapter,
    getPort: () => Number.parseInt(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || '0', 10) || null,
    isWatcherActive: () => false,
  });

  for (const route of routes) {
    app.api(
      route.path,
      async (data) => {
        try {
          return await route.handler(data || {});
        } catch (err) {
          const status =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number(/** @type {{ statusCode: number }} */ (err).statusCode)
              : 400;
          return new Response(
            JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
            { contentType: 'application/json; charset=utf-8', status }
          );
        }
      },
      route.method
    );
  }

  await app.run();
  return {
    mode: 'sidecar',
    app,
    async close() {
      clearInterval(codeReloadTimer);
      await app.close();
    },
  };
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  const studio = await startStudioSidecar({ watch: true });
  if (studio && 'url' in studio && studio.url) {
    console.log(`Polyprism Studio listening at ${studio.url}`);
  }
  const shutdown = async () => {
    await studio.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
