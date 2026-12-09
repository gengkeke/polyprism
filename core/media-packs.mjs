/**
 * On-demand animation & wallpaper pack catalog and verifier/downloader
 * for `wynneceles/ai-boot-animations` (CC BY-NC-ND 4.0 assets stored strictly
 * in user-local `user/media/packs/<pack>/` outside the git repository).
 * @module core/media-packs
 */

import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { getUserPaths } from './state.mjs';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const JSDELIVR_MAX_BYTES = 20 * 1024 * 1024;

export const UPSTREAM_REPO = 'wynneceles/ai-boot-animations';
export const UPSTREAM_LICENSE = 'CC BY-NC-ND 4.0';

export const MEDIA_PACK_IDS = Object.freeze(['gemini', 'deepseek', 'claude', 'codex', 'builtin']);
export const DOWNLOADABLE_PACK_IDS = Object.freeze(['gemini', 'deepseek', 'claude', 'codex']);

export const MEDIA_PACKS = Object.freeze({
  gemini: Object.freeze({
    id: 'gemini',
    upstreamDir: 'antigravity',
    name: 'Gemini 双剑少女',
    subtitle: 'Antigravity · Twin-Blade Gemini',
    fadeStartSeconds: 12.93,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: Object.freeze({ repoPath: 'antigravity/docs/preview.jpg', localName: 'preview.jpg' }),
      loop: Object.freeze({ repoPath: 'antigravity/assets/loop.mp4', localName: 'loop.mp4' }),
      intro: Object.freeze({ repoPath: 'antigravity/assets/intro.mp4', localName: 'intro.mp4' }),
      license: Object.freeze({ repoPath: 'antigravity/assets/LICENSE.md', localName: 'LICENSE.md' }),
    }),
  }),
  deepseek: Object.freeze({
    id: 'deepseek',
    upstreamDir: 'deepseek',
    name: 'DeepSeek 深海弓手',
    subtitle: 'DeepSeek Harness · Abyssal Archer',
    fadeStartSeconds: 9.5,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: Object.freeze({ repoPath: 'deepseek/docs/preview.jpg', localName: 'preview.jpg' }),
      loop: Object.freeze({ repoPath: 'deepseek/assets/loop.mp4', localName: 'loop.mp4' }),
      intro: Object.freeze({ repoPath: 'deepseek/assets/intro.mp4', localName: 'intro.mp4' }),
      license: Object.freeze({ repoPath: 'deepseek/assets/LICENSE.md', localName: 'LICENSE.md' }),
    }),
  }),
  claude: Object.freeze({
    id: 'claude',
    upstreamDir: 'claude',
    name: 'Claude 月下持剑少女',
    subtitle: 'Claude · Moonlit Blade',
    fadeStartSeconds: 12.0,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: Object.freeze({ repoPath: 'claude/docs/preview.jpg', localName: 'preview.jpg' }),
      loop: Object.freeze({ repoPath: 'claude/assets/loop.mp4', localName: 'loop.mp4' }),
      intro: Object.freeze({ repoPath: 'claude/assets/intro.mp4', localName: 'intro.mp4' }),
      license: Object.freeze({ repoPath: 'claude/assets/LICENSE.md', localName: 'LICENSE.md' }),
    }),
  }),
  codex: Object.freeze({
    id: 'codex',
    upstreamDir: 'codex',
    name: 'Codex 星空塔罗龙娘',
    subtitle: 'Codex / GPT · Starlight Tarot',
    fadeStartSeconds: 12.0,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: Object.freeze({ repoPath: 'codex/docs/preview.jpg', localName: 'preview.jpg' }),
      loop: Object.freeze({ repoPath: 'codex/assets/loop.mp4', localName: 'loop.mp4' }),
      intro: Object.freeze({ repoPath: 'codex/assets/intro.mp4', localName: 'intro.mp4' }),
      license: Object.freeze({ repoPath: 'codex/assets/LICENSE.md', localName: 'LICENSE.md' }),
    }),
  }),
  builtin: Object.freeze({
    id: 'builtin',
    upstreamDir: null,
    name: 'Built-in 星空 / 雨林',
    subtitle: 'Offline MIT Assets',
    fadeStartSeconds: 0,
    fadeDurationSeconds: 0.8,
    files: null,
  }),
});

/**
 * Normalize pack identifier, falling back to `'builtin'`.
 * @param {string | undefined | null} packId
 * @returns {'gemini' | 'deepseek' | 'claude' | 'codex' | 'builtin'}
 */
export function normalizeMediaPack(packId) {
  if (
    packId === 'gemini' ||
    packId === 'deepseek' ||
    packId === 'claude' ||
    packId === 'codex' ||
    packId === 'builtin'
  ) {
    return packId;
  }
  return 'builtin';
}

/**
 * Directory storing downloaded user-local animation & wallpaper packs.
 * @param {string} [userDir]
 * @returns {string}
 */
export function getPacksDir(userDir) {
  return join(getUserPaths(userDir).userDir, 'media', 'packs');
}

async function statFile(filePath) {
  try {
    const st = await stat(filePath);
    return st.isFile() && st.size > 0
      ? { exists: true, size: st.size, path: filePath }
      : { exists: false, size: 0, path: filePath };
  } catch {
    return { exists: false, size: 0, path: filePath };
  }
}

/**
 * Inspect local readiness of a media pack.
 * @param {string} packId
 * @param {{ userDir?: string, rootDir?: string }} [options]
 */
export async function inspectMediaPack(packId, { userDir, rootDir = DEFAULT_ROOT_DIR } = {}) {
  const id = normalizeMediaPack(packId);
  const spec = MEDIA_PACKS[id];

  if (id === 'builtin') {
    const resolvedRoot = resolve(rootDir);
    const [preview, loop] = await Promise.all([
      statFile(join(resolvedRoot, 'assets', 'wallpapers', 'starry-purple.jpg')),
      statFile(join(resolvedRoot, 'assets', 'wallpapers', 'forest-rain.mp4')),
    ]);
    return {
      id: spec.id,
      name: spec.name,
      subtitle: spec.subtitle,
      license: 'MIT',
      fadeStartSeconds: spec.fadeStartSeconds,
      fadeDurationSeconds: spec.fadeDurationSeconds,
      dir: join(resolvedRoot, 'assets', 'wallpapers'),
      files: {
        preview,
        loop,
        intro: { exists: false, size: 0, path: null },
        license: { exists: true, size: 0, path: join(resolvedRoot, 'THIRD_PARTY_NOTICES.md') },
      },
      readyPreview: preview.exists,
      readyLoop: loop.exists,
      readyIntro: false,
      ready: preview.exists || loop.exists,
    };
  }

  const packDir = join(getPacksDir(userDir), id);
  const [preview, loop, intro, license] = await Promise.all([
    statFile(join(packDir, spec.files.preview.localName)),
    statFile(join(packDir, spec.files.loop.localName)),
    statFile(join(packDir, spec.files.intro.localName)),
    statFile(join(packDir, spec.files.license.localName)),
  ]);

  return {
    id: spec.id,
    name: spec.name,
    subtitle: spec.subtitle,
    license: UPSTREAM_LICENSE,
    fadeStartSeconds: spec.fadeStartSeconds,
    fadeDurationSeconds: spec.fadeDurationSeconds,
    dir: packDir,
    files: { preview, loop, intro, license },
    readyPreview: preview.exists,
    readyLoop: loop.exists,
    readyIntro: intro.exists,
    ready: preview.exists || loop.exists || intro.exists,
  };
}

/**
 * Inspect all available media packs.
 * @param {{ userDir?: string, rootDir?: string }} [options]
 */
export async function listMediaPacks({ userDir, rootDir = DEFAULT_ROOT_DIR } = {}) {
  return Promise.all(MEDIA_PACK_IDS.map((id) => inspectMediaPack(id, { userDir, rootDir })));
}

/**
 * Convert inspected packs into runtime URL descriptors served by the loopback media server.
 * @param {Array<Awaited<ReturnType<typeof inspectMediaPack>>>} packs
 * @param {string | null} mediaBaseUrl
 */
export function buildPackMediaUrls(packs, mediaBaseUrl) {
  /** @type {Record<string, { previewUrl: string | null, loopUrl: string | null, introUrl: string | null, fadeStartSeconds: number, fadeDurationSeconds: number }>} */
  const out = {};
  if (!mediaBaseUrl) return out;
  const base = mediaBaseUrl.replace(/\/$/, '');
  for (const pack of packs) {
    if (pack.id === 'builtin') {
      out.builtin = {
        previewUrl: pack.readyPreview ? `${base}/media/builtin/starry-purple.jpg` : null,
        loopUrl: pack.readyLoop ? `${base}/media/builtin/forest-rain.mp4` : null,
        introUrl: null,
        fadeStartSeconds: 0,
        fadeDurationSeconds: 0.8,
      };
      continue;
    }
    out[pack.id] = {
      previewUrl: pack.readyPreview ? `${base}/media/packs/${pack.id}/preview.jpg` : null,
      loopUrl: pack.readyLoop ? `${base}/media/packs/${pack.id}/loop.mp4` : null,
      introUrl: pack.readyIntro ? `${base}/media/packs/${pack.id}/intro.mp4` : null,
      fadeStartSeconds: pack.fadeStartSeconds,
      fadeDurationSeconds: pack.fadeDurationSeconds,
    };
  }
  return out;
}

function buildGitHubHeaders(accept = 'application/vnd.github+json') {
  /** @type {Record<string, string>} */
  const headers = {
    'User-Agent': 'polyprism',
    Accept: accept,
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function writeResponseToFile(res, destPath) {
  const tmpPath = `${destPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    if (res.body && typeof res.body.getReader === 'function') {
      const nodeStream = Readable.fromWeb(res.body);
      await pipeline(nodeStream, createWriteStream(tmpPath));
    } else {
      const buf = Buffer.from(await res.arrayBuffer());
      await writeFile(tmpPath, buf);
    }
    const st = await stat(tmpPath);
    if (!st.isFile() || st.size <= 0) {
      throw new Error(`Downloaded empty file for ${destPath}`);
    }
    await rename(tmpPath, destPath);
    return st.size;
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

/**
 * Fetch a media pack verbatim from `wynneceles/ai-boot-animations` into `user/media/packs/<packId>/`.
 * Uses GitHub Trees + Blob API (raw mode) with jsDelivr CDN fallback for assets <= 20 MB.
 *
 * @param {'gemini' | 'deepseek' | 'claude' | 'codex'} packId
 * @param {{
 *   userDir?: string,
 *   only?: Array<'preview' | 'loop' | 'intro' | 'license'>,
 *   onProgress?: (event: { key: string, repoPath: string, source: string, bytes?: number }) => void,
 *   fetchImpl?: typeof fetch
 * }} [options]
 */
export async function fetchMediaPack(
  packId,
  {
    userDir,
    only = ['preview', 'loop', 'intro', 'license'],
    onProgress,
    fetchImpl = fetch,
  } = {}
) {
  const id = String(packId || '').trim().toLowerCase();
  if (!DOWNLOADABLE_PACK_IDS.includes(/** @type {any} */ (id))) {
    throw new Error(
      `Unsupported downloadable pack "${packId}". Choose one of: ${DOWNLOADABLE_PACK_IDS.join(', ')}.`
    );
  }

  const spec = MEDIA_PACKS[/** @type {'gemini' | 'deepseek' | 'claude' | 'codex'} */ (id)];
  const packDir = join(getPacksDir(userDir), id);
  await mkdir(packDir, { recursive: true });

  const requestedKeys = Array.from(
    new Set(only.map((k) => String(k).trim().toLowerCase()).filter((k) => k in spec.files))
  );
  if (requestedKeys.length === 0) {
    throw new Error(`No valid asset keys in [${only.join(', ')}]. Expected preview, loop, intro, license.`);
  }
  if (!requestedKeys.includes('license')) {
    requestedKeys.push('license');
  }

  const treeUrl = `https://api.github.com/repos/${UPSTREAM_REPO}/git/trees/main?recursive=1`;
  const treeRes = await fetchImpl(treeUrl, { headers: buildGitHubHeaders() });
  if (!treeRes.ok) {
    throw new Error(`Failed to fetch repository tree (${treeRes.status}) from ${treeUrl}`);
  }
  const treeJson = await treeRes.json();
  const entries = Array.isArray(treeJson?.tree) ? treeJson.tree : [];
  /** @type {Map<string, { sha: string, size: number }>} */
  const blobMap = new Map();
  for (const item of entries) {
    if (item && item.type === 'blob' && item.path && item.sha) {
      blobMap.set(item.path, { sha: item.sha, size: Number(item.size) || 0 });
    }
  }

  const downloaded = [];
  for (const key of requestedKeys) {
    const fileSpec = spec.files[key];
    const destPath = join(packDir, fileSpec.localName);
    const meta = blobMap.get(fileSpec.repoPath);
    if (!meta) {
      throw new Error(`Missing upstream asset "${fileSpec.repoPath}" in ${UPSTREAM_REPO}.`);
    }

    let sourceUsed = 'github-blob-api';
    let bytes = 0;

    const blobUrl = `https://api.github.com/repos/${UPSTREAM_REPO}/git/blobs/${meta.sha}`;
    let blobErr = null;
    try {
      const res = await fetchImpl(blobUrl, { headers: buildGitHubHeaders('application/vnd.github.raw') });
      if (!res.ok) {
        throw new Error(`GitHub Blob API HTTP ${res.status}`);
      }
      bytes = await writeResponseToFile(res, destPath);
    } catch (err) {
      blobErr = err;
    }

    if (blobErr) {
      if (meta.size > 0 && meta.size <= JSDELIVR_MAX_BYTES) {
        const cdnUrl = `https://cdn.jsdelivr.net/gh/${UPSTREAM_REPO}@main/${fileSpec.repoPath}`;
        const cdnRes = await fetchImpl(cdnUrl, { headers: { 'User-Agent': 'polyprism' } });
        if (!cdnRes.ok) {
          throw new Error(`Download failed for ${fileSpec.repoPath}: ${blobErr.message}; jsDelivr HTTP ${cdnRes.status}`);
        }
        sourceUsed = 'jsdelivr';
        bytes = await writeResponseToFile(cdnRes, destPath);
      } else {
        throw new Error(`Download failed for ${fileSpec.repoPath}: ${blobErr.message}`);
      }
    }

    const record = {
      key,
      localName: fileSpec.localName,
      repoPath: fileSpec.repoPath,
      path: destPath,
      bytes,
      source: sourceUsed,
    };
    downloaded.push(record);
    if (typeof onProgress === 'function') {
      onProgress(record);
    }
  }

  return {
    ok: true,
    packId: id,
    dir: packDir,
    license: UPSTREAM_LICENSE,
    downloaded,
  };
}
