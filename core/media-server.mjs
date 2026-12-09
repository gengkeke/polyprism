/**
 * Loopback-only HTTP Range streaming server for local wallpaper and boot intro videos.
 * Allows Antigravity's `https://127.0.0.1` renderer to stream large MP4s smoothly
 * via `206 Partial Content` without embedding multi-megabyte base64 payloads over CDP.
 * @module core/media-server
 */

import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOWNLOADABLE_PACK_IDS, getPacksDir } from './media-packs.mjs';
import { ensureUserDirs, getUserPaths, loadConfig } from './state.mjs';
import { detectMediaMime } from './wallpaper-runtime.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_MEDIA_PORT = 47120;
export const STUDIO_MEDIA_PORT = 47119;

const ALLOWED_PACK_FILES = new Set(['preview.jpg', 'loop.mp4', 'intro.mp4']);
const ALLOWED_BUILTIN_FILES = new Set(['starry-purple.jpg', 'forest-rain.mp4']);

const EXT_TO_MIME = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
});

function sendJson(res, statusCode, payload) {
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * Stream a file over HTTP with strict `Range: bytes=start-end` (`206 Partial Content`) support.
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} filePath
 * @param {string} mime
 */
export async function streamMediaFile(req, res, filePath, mime) {
  let fileStat;
  try {
    fileStat = await stat(filePath);
  } catch {
    sendJson(res, 404, { error: 'Media file not found' });
    return;
  }

  if (!fileStat.isFile() || fileStat.size <= 0) {
    sendJson(res, 404, { error: 'Media file unavailable' });
    return;
  }

  const total = fileStat.size;
  const baseHeaders = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
    'Cache-Control': 'no-store',
  };

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  if (rangeHeader) {
    const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/i);
    if (!match) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }

    const start = Number.parseInt(match[1], 10);
    const parsedEnd = match[2] ? Number.parseInt(match[2], 10) : total - 1;
    const end = Math.min(parsedEnd, total - 1);

    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
      res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }

    const chunkSize = end - start + 1;
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Content-Length': chunkSize,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(filePath, { start, end });
    stream.on('error', () => {
      try {
        res.destroy();
      } catch {
        // ignore
      }
    });
    res.on('close', () => {
      stream.destroy();
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    ...baseHeaders,
    'Content-Length': total,
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on('error', () => {
    try {
      res.destroy();
    } catch {
      // ignore
    }
  });
  res.on('close', () => {
    stream.destroy();
  });
  stream.pipe(res);
}

/**
 * Build an HTTP request handler serving `/health` and `/media/*` routes.
 * Can run standalone or be mounted inside Studio Server.
 * @param {{ userDir?: string, rootDir?: string }} [options]
 */
export function createMediaRequestHandler({ userDir, rootDir = DEFAULT_ROOT_DIR } = {}) {
  const resolvedUserDir = getUserPaths(userDir).userDir;
  const resolvedRootDir = resolve(rootDir);

  return async function handleMediaRequest(req, res) {
    const method = req.method || 'GET';
    const rawUrl = req.url || '/';
    const pathname = new URL(rawUrl, 'http://127.0.0.1').pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range',
      });
      res.end();
      return true;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      return false;
    }

    if (pathname === '/health' || pathname === '/media/health') {
      sendJson(res, 200, { ok: true, pid: process.pid });
      return true;
    }

    const packMatch = pathname.match(/^\/media\/packs\/([^/]+)\/([^/]+)$/);
    if (packMatch) {
      const packId = decodeURIComponent(packMatch[1]);
      const filename = decodeURIComponent(packMatch[2]);
      if (!DOWNLOADABLE_PACK_IDS.includes(/** @type {any} */ (packId)) || !ALLOWED_PACK_FILES.has(filename)) {
        sendJson(res, 400, { error: 'Disallowed pack or filename' });
        return true;
      }
      const filePath = join(getPacksDir(resolvedUserDir), packId, filename);
      const mime = EXT_TO_MIME[extname(filename).toLowerCase()] || 'application/octet-stream';
      await streamMediaFile(req, res, filePath, mime);
      return true;
    }

    const builtinMatch = pathname.match(/^\/media\/builtin\/([^/]+)$/);
    if (builtinMatch) {
      const filename = decodeURIComponent(builtinMatch[1]);
      if (!ALLOWED_BUILTIN_FILES.has(filename)) {
        sendJson(res, 400, { error: 'Disallowed builtin media filename' });
        return true;
      }
      const filePath = join(resolvedRootDir, 'assets', 'wallpapers', filename);
      const mime = EXT_TO_MIME[extname(filename).toLowerCase()] || 'application/octet-stream';
      await streamMediaFile(req, res, filePath, mime);
      return true;
    }

    if (pathname === '/media/custom') {
      const { config } = await loadConfig(resolvedUserDir);
      const customPath = typeof config.wallpaperCustomPath === 'string' && config.wallpaperCustomPath.trim()
        ? resolve(config.wallpaperCustomPath.trim())
        : null;
      const mimeInfo = customPath ? detectMediaMime(customPath) : null;
      if (!customPath || !mimeInfo) {
        sendJson(res, 404, { error: 'No valid custom wallpaper configured' });
        return true;
      }
      await streamMediaFile(req, res, customPath, mimeInfo.mime);
      return true;
    }

    return false;
  };
}

export function getMediaServerStatePath(userDir) {
  return join(getUserPaths(userDir).userDir, 'media-server.json');
}

function listenLoopback(server, port) {
  return new Promise((resolveListen, rejectListen) => {
    const onError = (err) => {
      server.off('listening', onListening);
      rejectListen(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolveListen();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

/**
 * Start the loopback media server inside the current process and record `user/media-server.json`.
 * Falls back to an ephemeral port (`0`) if the requested port is busy.
 * @param {{ port?: number, userDir?: string, rootDir?: string, persistState?: boolean }} [options]
 */
export async function startMediaServerInProcess({
  port = DEFAULT_MEDIA_PORT,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  persistState = true,
} = {}) {
  const paths = await ensureUserDirs(userDir);
  const handler = createMediaRequestHandler({ userDir: paths.userDir, rootDir });
  const server = createServer(async (req, res) => {
    try {
      const handled = await handler(req, res);
      if (!handled && !res.headersSent) {
        sendJson(res, 404, { error: 'Not found' });
      }
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
      }
    }
  });

  try {
    await listenLoopback(server, port);
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'EADDRINUSE' && port !== 0) {
      await listenLoopback(server, 0);
    } else {
      throw err;
    }
  }

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const url = `http://127.0.0.1:${actualPort}`;
  const statePath = getMediaServerStatePath(paths.userDir);

  if (persistState) {
    await mkdir(dirname(statePath), { recursive: true });
    await writeFile(
      statePath,
      `${JSON.stringify({ pid: process.pid, port: actualPort, url, startedAt: new Date().toISOString() }, null, 2)}\n`,
      'utf8'
    );
  }

  return {
    server,
    port: actualPort,
    url,
    statePath,
    async close() {
      await new Promise((resolveClose) => server.close(() => resolveClose()));
      if (persistState) {
        try {
          const raw = await readFile(statePath, 'utf8');
          const info = JSON.parse(raw);
          if (info.pid === process.pid && info.port === actualPort) {
            await rm(statePath, { force: true });
          }
        } catch {
          // ignore
        }
      }
    },
  };
}

async function probeMediaEndpoint(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/media/health`, {
      signal: AbortSignal.timeout(500),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body && body.ok ? body : null;
  } catch {
    return null;
  }
}

/**
 * Inspect whether a recorded loopback media server or Studio sidecar is healthy and reachable.
 * @param {string} [userDir]
 * @param {{ fallbackStudio?: boolean }} [options]
 */
export async function getMediaServerStatus(userDir, { fallbackStudio = true } = {}) {
  const statePath = getMediaServerStatePath(userDir);
  try {
    const raw = await readFile(statePath, 'utf8');
    const info = JSON.parse(raw);
    if (info && Number.isInteger(info.port) && info.url) {
      const body = await probeMediaEndpoint(info.url);
      if (body) {
        return {
          running: true,
          pid: body.pid ?? info.pid ?? null,
          port: info.port,
          url: info.url,
          statePath,
        };
      }
    }
  } catch {
    // not running or unreachable
  }

  if (fallbackStudio) {
    const studioUrl = `http://127.0.0.1:${STUDIO_MEDIA_PORT}`;
    const studioBody = await probeMediaEndpoint(studioUrl);
    if (studioBody) {
      return {
        running: true,
        pid: studioBody.pid ?? null,
        port: STUDIO_MEDIA_PORT,
        url: studioUrl,
        statePath,
        viaStudio: true,
      };
    }
  }

  return { running: false, pid: null, port: null, url: null, statePath };
}

/**
 * Ensure the detached loopback media server is running for live Antigravity video streaming.
 * @param {{ userDir?: string, rootDir?: string, port?: number }} [options]
 */
export async function ensureMediaServerRunning({
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  port = DEFAULT_MEDIA_PORT,
} = {}) {
  const paths = await ensureUserDirs(userDir);
  const existing = await getMediaServerStatus(paths.userDir);
  if (existing.running) {
    return { ...existing, started: false };
  }

  const installScript = resolve(rootDir, 'install.mjs');
  const child = spawn(
    process.execPath,
    [installScript, 'media', 'server', 'run', '--user-dir', paths.userDir, '--port', String(port)],
    {
      cwd: resolve(rootDir),
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }
  );
  child.unref();

  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 150));
    const st = await getMediaServerStatus(paths.userDir);
    if (st.running) {
      return { ...st, started: true };
    }
  }

  return {
    running: false,
    pid: child.pid ?? null,
    port: null,
    url: null,
    started: false,
    statePath: getMediaServerStatePath(paths.userDir),
  };
}

/**
 * Stop any background loopback media server recorded in `user/media-server.json`.
 * @param {string} [userDir]
 */
export async function stopMediaServer(userDir) {
  const status = await getMediaServerStatus(userDir);
  const statePath = status.statePath;
  let pid = status.pid;

  if (pid === null) {
    try {
      const info = JSON.parse(await readFile(statePath, 'utf8'));
      if (Number.isInteger(info?.pid)) pid = info.pid;
    } catch {
      // ignore
    }
  }

  let stopped = false;
  if (Number.isInteger(pid) && pid > 0 && pid !== process.pid) {
    try {
      process.kill(pid);
      stopped = true;
    } catch {
      stopped = false;
    }
  }
  await rm(statePath, { force: true }).catch(() => {});
  return { ok: true, stopped, pid };
}
