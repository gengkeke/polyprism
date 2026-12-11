/**
 * Bundled wallpaper & boot animation pack catalog and resolver (`assets/packs/<pack>/`).
 * @module core/media-packs
 */

import { stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const UPSTREAM_LICENSE = 'CC BY-NC-ND 4.0';
export const DEFAULT_MEDIA_PACK = 'starwind';
export const MEDIA_PACK_IDS = Object.freeze(['starwind', 'gemini', 'deepseek', 'claude', 'codex']);

export const MEDIA_PACKS = Object.freeze({
  starwind: Object.freeze({
    id: 'starwind',
    name: '星风双子 · Starwind Gemini',
    subtitle: 'Original Seedream 2.5K & Seedance 4K',
    license: 'MIT',
    fadeStartSeconds: 4.8,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: 'preview.jpg',
      loop: 'loop.mp4',
      intro: 'intro.mp4',
      license: 'LICENSE.md',
    }),
  }),
  gemini: Object.freeze({
    id: 'gemini',
    name: 'Gemini 双剑少女',
    subtitle: 'Antigravity · Twin-Blade Gemini',
    license: UPSTREAM_LICENSE,
    fadeStartSeconds: 12.93,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: 'preview.jpg',
      loop: 'loop.mp4',
      intro: 'intro.mp4',
      license: 'LICENSE.md',
    }),
  }),
  deepseek: Object.freeze({
    id: 'deepseek',
    name: 'DeepSeek 深海弓手',
    subtitle: 'DeepSeek Harness · Abyssal Archer',
    license: UPSTREAM_LICENSE,
    fadeStartSeconds: 9.5,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: 'preview.jpg',
      loop: 'loop.mp4',
      intro: 'intro.mp4',
      license: 'LICENSE.md',
    }),
  }),
  claude: Object.freeze({
    id: 'claude',
    name: 'Claude 月下持剑少女',
    subtitle: 'Claude · Moonlit Blade',
    license: UPSTREAM_LICENSE,
    fadeStartSeconds: 12.0,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: 'preview.jpg',
      loop: 'loop.mp4',
      intro: 'intro.mp4',
      license: 'LICENSE.md',
    }),
  }),
  codex: Object.freeze({
    id: 'codex',
    name: 'Codex 星空塔罗龙娘',
    subtitle: 'Codex / GPT · Starlight Tarot',
    license: UPSTREAM_LICENSE,
    fadeStartSeconds: 12.0,
    fadeDurationSeconds: 1.2,
    files: Object.freeze({
      preview: 'preview.jpg',
      loop: 'loop.mp4',
      intro: 'intro.mp4',
      license: 'LICENSE.md',
    }),
  }),
});

/**
 * Normalize pack identifier, falling back to `'starwind'`.
 * @param {string | undefined | null} packId
 * @returns {'starwind' | 'gemini' | 'deepseek' | 'claude' | 'codex'}
 */
export function normalizeMediaPack(packId) {
  if (
    packId === 'starwind' ||
    packId === 'gemini' ||
    packId === 'deepseek' ||
    packId === 'claude' ||
    packId === 'codex'
  ) {
    return packId;
  }
  return DEFAULT_MEDIA_PACK;
}

/**
 * Directory storing repository-bundled animation & wallpaper packs (`assets/packs/`).
 * @param {string} [rootDir]
 * @returns {string}
 */
export function getBundledPacksDir(rootDir = DEFAULT_ROOT_DIR) {
  return join(resolve(rootDir), 'assets', 'packs');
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
 * Resolve a bundled media pack file under `assets/packs/<pack>/<filename>`.
 * @param {string} packId
 * @param {string} filename
 * @param {{ rootDir?: string }} [options]
 */
export async function resolvePackFilePath(packId, filename, { rootDir = DEFAULT_ROOT_DIR } = {}) {
  const id = normalizeMediaPack(packId);
  const bundledPath = join(getBundledPacksDir(rootDir), id, filename);
  return statFile(bundledPath);
}

/**
 * Inspect readiness of a bundled media pack under `assets/packs/`.
 * @param {string} packId
 * @param {{ rootDir?: string }} [options]
 */
export async function inspectMediaPack(packId, { rootDir = DEFAULT_ROOT_DIR } = {}) {
  const id = normalizeMediaPack(packId);
  const spec = MEDIA_PACKS[id];
  const packDir = join(getBundledPacksDir(rootDir), id);

  const [preview, loop, intro, license] = await Promise.all([
    resolvePackFilePath(id, spec.files.preview, { rootDir }),
    resolvePackFilePath(id, spec.files.loop, { rootDir }),
    resolvePackFilePath(id, spec.files.intro, { rootDir }),
    resolvePackFilePath(id, spec.files.license, { rootDir }),
  ]);

  return {
    id: spec.id,
    name: spec.name,
    subtitle: spec.subtitle,
    license: spec.license,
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
 * Inspect all available bundled media packs.
 * @param {{ rootDir?: string }} [options]
 */
export async function listMediaPacks({ rootDir = DEFAULT_ROOT_DIR } = {}) {
  return Promise.all(MEDIA_PACK_IDS.map((id) => inspectMediaPack(id, { rootDir })));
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
