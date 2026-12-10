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
import { normalizeBackdropMode } from './backdrop.mjs';
import { normalizeBeamMode } from './beam-runtime.mjs';
import { clampBootVolume } from './boot-runtime.mjs';
import { normalizeLocale } from './i18n-runtime.mjs';
import { DOWNLOADABLE_PACK_IDS, getPacksDir, normalizeMediaPack } from './media-packs.mjs';
import { normalizeMotionLevel } from './motion.mjs';
import { normalizeOpticalMode } from './optical.mjs';
import { ensureUserDirs, getUserPaths, loadConfig, saveConfig } from './state.mjs';
import { loadAllThemes } from './themes.mjs';
import {
  clampWallpaperBlur,
  clampWallpaperOpacity,
  clampWallpaperScrim,
  detectMediaMime,
  normalizeWallpaperMode,
} from './wallpaper-runtime.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_MEDIA_PORT = 47120;
export const STUDIO_MEDIA_PORT = 47119;

const ALLOWED_PACK_FILES = new Set(['preview.jpg', 'loop.mp4', 'intro.mp4']);
const ALLOWED_BUILTIN_FILES = new Set(['starry-purple.jpg', 'forest-rain.mp4']);
const MAX_CONFIG_BODY_BYTES = 16 * 1024;

const EXT_TO_MIME = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
});

function isAllowedLoopbackHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string' || !hostHeader.trim()) return true;
  const raw = hostHeader.trim().toLowerCase();
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(raw);
}

function isAllowedLoopbackOrigin(originHeader) {
  if (originHeader === undefined || originHeader === null || originHeader === '') return true;
  if (typeof originHeader !== 'string') return false;
  const raw = originHeader.trim();
  if (!raw || raw === 'null') return true;
  if (/^(?:vscode-file|file):\/\//i.test(raw)) return true;
  return /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i.test(raw);
}

function resolveCorsOrigin(req) {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim() : '';
  if (!origin) return '*';
  return isAllowedLoopbackOrigin(origin) ? origin : '*';
}

async function readSmallJsonBody(req, maxBytes = MAX_CONFIG_BODY_BYTES) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    throw Object.assign(new Error('Invalid JSON body'), { statusCode: 400 });
  }
}

/**
 * Sanitize an incoming appearance config patch from the browser settings card.
 * Rejects filesystem path keys (such as `wallpaperCustomPath`) and validates enums/ranges.
 * @param {Record<string, any>} body
 * @param {Set<string>} validThemeIds
 * @param {Record<string, any>} [currentConfig]
 * @returns {Record<string, any>}
 */
export function sanitizeConfigPatch(body, validThemeIds, currentConfig = {}) {
  /** @type {Record<string, any>} */
  const patch = {};
  if (!body || typeof body !== 'object') return patch;

  if (typeof body.activeTheme === 'string' && validThemeIds.has(body.activeTheme)) {
    patch.activeTheme = body.activeTheme;
  }
  if (typeof body.followSystem === 'boolean') {
    patch.followSystem = body.followSystem;
  }
  if (typeof body.lightTheme === 'string' && validThemeIds.has(body.lightTheme)) {
    patch.lightTheme = body.lightTheme;
  }
  if (typeof body.darkTheme === 'string' && validThemeIds.has(body.darkTheme)) {
    patch.darkTheme = body.darkTheme;
  }
  if (body.opticalMode !== undefined) {
    patch.opticalMode = normalizeOpticalMode(body.opticalMode);
  }
  if (body.backdropMode !== undefined) {
    patch.backdropMode = normalizeBackdropMode(body.backdropMode);
  }
  if (body.beamMode !== undefined) {
    patch.beamMode = normalizeBeamMode(body.beamMode);
  }
  if (body.motionLevel !== undefined) {
    const level = normalizeMotionLevel(body.motionLevel);
    patch.motionLevel = level;
    patch.motionEnabled = level !== 'off';
  }
  if (typeof body.wallpaperMode === 'string') {
    const mode = normalizeWallpaperMode(body.wallpaperMode);
    if (mode === body.wallpaperMode && (mode !== 'custom' || Boolean(currentConfig.wallpaperCustomPath))) {
      patch.wallpaperMode = mode;
    }
  }
  if (typeof body.wallpaperPack === 'string') {
    patch.wallpaperPack = normalizeMediaPack(body.wallpaperPack);
  }
  if (body.wallpaperOpacity !== undefined) {
    patch.wallpaperOpacity = clampWallpaperOpacity(body.wallpaperOpacity);
  }
  if (body.wallpaperBlur !== undefined) {
    patch.wallpaperBlur = clampWallpaperBlur(body.wallpaperBlur);
  }
  if (body.wallpaperScrim !== undefined) {
    patch.wallpaperScrim = clampWallpaperScrim(body.wallpaperScrim);
  }
  if (typeof body.bootEnabled === 'boolean') {
    patch.bootEnabled = body.bootEnabled;
  }
  if (body.bootVolume !== undefined) {
    patch.bootVolume = clampBootVolume(body.bootVolume);
  }
  if (typeof body.homeEnhance === 'boolean') {
    patch.homeEnhance = body.homeEnhance;
  }
  if (body.locale !== undefined) {
    patch.locale = normalizeLocale(body.locale);
  }
  return patch;
}

function sendJson(res, statusCode, payload, origin = '*') {
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type, Range',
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
 * Build an HTTP request handler serving `/health`, `/media/*`, and `/api/config*` routes.
 * Can run standalone or be mounted inside Daemon / Studio Server.
 * @param {{
 *   userDir?: string,
 *   rootDir?: string,
 *   onConfigPersisted?: (config: Record<string, any>, patch: Record<string, any>) => unknown
 * }} [options]
 */
export function createMediaRequestHandler({ userDir, rootDir = DEFAULT_ROOT_DIR, onConfigPersisted } = {}) {
  const resolvedUserDir = getUserPaths(userDir).userDir;
  const resolvedRootDir = resolve(rootDir);

  return async function handleMediaRequest(req, res) {
    const method = req.method || 'GET';
    const rawUrl = req.url || '/';
    const pathname = new URL(rawUrl, 'http://127.0.0.1').pathname;
    const corsOrigin = resolveCorsOrigin(req);

    if (method === 'OPTIONS') {
      if (!isAllowedLoopbackHostHeader(req.headers?.host) || !isAllowedLoopbackOrigin(req.headers?.origin)) {
        sendJson(res, 403, { error: 'Forbidden origin or host' });
        return true;
      }
      res.writeHead(204, {
        'Access-Control-Allow-Origin': corsOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, Content-Type',
      });
      res.end();
      return true;
    }

    if (pathname === '/api/config' && method === 'GET') {
      if (!isAllowedLoopbackHostHeader(req.headers?.host) || !isAllowedLoopbackOrigin(req.headers?.origin)) {
        sendJson(res, 403, { error: 'Forbidden origin or host' });
        return true;
      }
      const { config } = await loadConfig(resolvedUserDir);
      sendJson(res, 200, { ok: true, config }, corsOrigin);
      return true;
    }

    if (pathname === '/api/config/patch' && method === 'POST') {
      if (!isAllowedLoopbackHostHeader(req.headers?.host) || !isAllowedLoopbackOrigin(req.headers?.origin)) {
        sendJson(res, 403, { error: 'Forbidden origin or host' });
        return true;
      }
      try {
        const body = await readSmallJsonBody(req);
        const [{ config: currentConfig }, themeEntries] = await Promise.all([
          loadConfig(resolvedUserDir),
          loadAllThemes({ rootDir: resolvedRootDir, userDir: resolvedUserDir }),
        ]);
        const validThemeIds = new Set(themeEntries.map((item) => item.theme.id));
        const cleanPatch = sanitizeConfigPatch(body, validThemeIds, currentConfig);
        const saved = await saveConfig(resolvedUserDir, cleanPatch);
        if (typeof onConfigPersisted === 'function') {
          try {
            await onConfigPersisted(saved.config, cleanPatch);
          } catch {
            // non-fatal callback error
          }
        }
        sendJson(
          res,
          200,
          { ok: true, config: saved.config, updatedKeys: Object.keys(cleanPatch) },
          corsOrigin
        );
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'statusCode' in err
            ? Number(/** @type {{ statusCode: number }} */ (err).statusCode)
            : 400;
        sendJson(res, code, { error: err instanceof Error ? err.message : String(err) }, corsOrigin);
      }
      return true;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      return false;
    }

    if (pathname === '/health' || pathname === '/media/health') {
      sendJson(res, 200, { ok: true, pid: process.pid }, corsOrigin);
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
 * Start the loopback media + config gateway inside the current process and record `user/media-server.json`.
 * Falls back to an ephemeral port (`0`) if the requested port is busy.
 * @param {{
 *   port?: number,
 *   userDir?: string,
 *   rootDir?: string,
 *   persistState?: boolean,
 *   onConfigPersisted?: (config: Record<string, any>, patch: Record<string, any>) => unknown
 * }} [options]
 */
export async function startMediaServerInProcess({
  port = DEFAULT_MEDIA_PORT,
  userDir,
  rootDir = DEFAULT_ROOT_DIR,
  persistState = true,
  onConfigPersisted,
} = {}) {
  const paths = await ensureUserDirs(userDir);
  const handler = createMediaRequestHandler({
    userDir: paths.userDir,
    rootDir,
    onConfigPersisted,
  });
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
