#!/usr/bin/env node
/**
 * Generate original Polyprism keyframe images (Seedream 5.5) and MP4 wallpapers/intros (Seedance 2.5)
 * via Volcengine Ark APIs. Never logs or prints the API key stored in `.seedance`.
 * @module scripts/generate-seedance-media
 */

import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ARK_TASKS_URL = 'https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks';
const ARK_IMAGES_URL = 'https://ark.cn-beijing.volces.com/api/v3/images/generations';
const DEFAULT_VIDEO_MODEL = 'doubao-seedance-2-5-260628';
const DEFAULT_IMAGE_MODEL = 'doubao-seedream-5-5-261028';
const POLL_INTERVAL_MS = 6000;
const MAX_WAIT_MS = 15 * 60 * 1000;

export const DEFAULT_PROMPTS = Object.freeze({
  image:
    'Masterpiece 16:9 anime game CG splash portrait, ultra-sharp clean anime illustration with crisp edges and soft cinematic cel-painterly shading (high-clarity Hoyoverse / Wallpaper Engine live wallpaper aesthetic, engineered for sharp high-definition video motion). Crisp waist-up medium close-up of a single captivating original Gemini zodiac anime girl positioned on the right-center of the frame: expressive detailed anime face with mesmerizing heterochromia eyes (one luminous sky-cyan eye, one warm starlight-gold eye), long flowing silver-violet twin-stream hair with broad well-defined hair locks billowing gracefully in a gentle night wind, wearing an elegant deep obsidian-blue and silver astronomical silk dress with long sweeping translucent veil ribbons drifting softly across the night air. She lightly raises one slender hand as two soft glowing twin starlight orbs (one golden, one ice-blue) orbit gently above her open palm with subtle smooth light trails. Expansive calm deep midnight-navy sky and soft dreamy distant clouds across the left third for crisp desktop readability, accented with a few large clean glowing stardust petals and soft cinematic foreground bokeh. Razor-sharp facial clarity, clean uncluttered background with zero tiny noisy clutter, vivid blue-gold rim lighting, strictly no text, no watermark, no borders.',
  introFirst:
    'Masterpiece 16:9 anime game CG atmospheric opening frame, razor-sharp clean painterly cel style, deep midnight-navy starry night sky (#070916 to #151b3a) with soft glowing clouds and a crisp pale crescent moon in the upper right, distant moonlit silhouette castle far on the right horizon. Two tiny luminous twin starlight orbs (one warm gold, one ice-blue) igniting softly in the calm dark sky with subtle concentric light trails and a few large glowing stardust petals drifting gently. Ultra-clean atmospheric darkness, strictly no characters yet, no text, no watermark.',
  loop:
    'Locked static camera, zero camera movement, ultra-sharp high-definition 16:9 anime CG live wallpaper seamless loop. The silver-violet twin-tail heterochromia Gemini anime girl remains gracefully poised with razor-sharp facial and eye clarity while her long flowing twin-tail hair locks and translucent starry silk sleeves billow smoothly in a gentle night breeze; the two luminous twin starlight orbs (one golden, one ice-blue) orbit smoothly and continuously above her open palm with subtle glowing light trails; soft glowing foreground bokeh petals drift gently across the dark midnight sky and distant clouds shift imperceptibly beneath the crescent moon, returning seamlessly to the exact starting frame. Subtle natural blinking and gentle breathing, ultra-crisp anime lineart, zero motion blur on face, no camera shake, no abrupt cuts, no text.',
  intro:
    'Ultra-sharp cinematic 16:9 anime game splash intro animation. Starting from a serene deep midnight-navy sky with moonlit clouds as two radiant twin starlight orbs (one warm golden, one ice-blue) ignite and swirl gracefully across the night air, luminous stardust petals sweep smoothly across the frame, revealing the razor-sharp silver-violet twin-tail heterochromia Gemini anime girl gracefully holding the orbiting twin starlight orbs above her open palm as her flowing hair and starry silk sleeves billow in the night breeze, smoothly settling into the exact final high-clarity anime CG illustration. Accompanied by a soft ethereal celesta and harp chime with gentle night breeze ambience, ultra-crisp anime CG rendering, no text, no watermark.',
});

function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq !== -1) {
      out[token.slice(2, eq)] = token.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      out[token.slice(2)] = argv[i + 1];
      i += 1;
    } else {
      out[token.slice(2)] = 'true';
    }
  }
  return out;
}

/**
 * Load the Ark API key from `.seedance` without ever exposing its value in errors or logs.
 * @param {string} [rootDir]
 * @returns {Promise<string>}
 */
async function loadSeedanceApiKey(rootDir = ROOT_DIR) {
  const keyPath = join(rootDir, '.seedance');
  const raw = await readFile(keyPath, 'utf8');
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  for (const line of lines) {
    const kv = line.match(/^(?:ARK_API_KEY|SEEDANCE_API_KEY|VOLCENGINE_ARK_API_KEY|API_KEY)\s*=\s*(.+)$/i);
    if (kv) {
      return kv[1].trim().replace(/^['"]|['"]$/g, '');
    }
    if (!line.includes('=')) {
      return line.replace(/^['"]|['"]$/g, '');
    }
  }
  throw new Error('No API key found inside .seedance');
}

async function encodeImageAsDataUri(imagePath) {
  const resolved = resolve(imagePath);
  const buf = await readFile(resolved);
  const ext = extname(resolved).toLowerCase();
  const mime =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
        ? 'image/webp'
        : 'image/jpeg';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function writeBufferAtomic(buf, outPath) {
  const dest = resolve(outPath);
  await mkdir(dirname(dest), { recursive: true });
  const tmpPath = `${dest}.tmp-${process.pid}-${Date.now()}`;
  try {
    await writeFile(tmpPath, buf);
    const st = await stat(tmpPath);
    if (!st.isFile() || st.size <= 0) {
      throw new Error(`Empty image output: ${dest}`);
    }
    await rename(tmpPath, dest);
    return { path: dest, bytes: st.size };
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function downloadFileAtomic(fileUrl, outPath, { requireMp4 = false } = {}) {
  const dest = resolve(outPath);
  await mkdir(dirname(dest), { recursive: true });
  const tmpPath = `${dest}.tmp-${process.pid}-${Date.now()}`;
  try {
    const res = await fetch(fileUrl);
    if (!res.ok) {
      throw new Error(`Failed to download generated asset: HTTP ${res.status}`);
    }
    if (res.body && typeof res.body.getReader === 'function') {
      await pipeline(Readable.fromWeb(res.body), createWriteStream(tmpPath));
    } else {
      const buf = Buffer.from(await res.arrayBuffer());
      await writeFile(tmpPath, buf);
    }
    if (requireMp4) {
      const header = (await readFile(tmpPath)).subarray(0, 12);
      if (!header.includes(Buffer.from('ftyp'))) {
        throw new Error(`Downloaded file does not contain an MP4 ftyp header: ${dest}`);
      }
    }
    const st = await stat(tmpPath);
    if (!st.isFile() || st.size <= 0) {
      throw new Error(`Downloaded empty file: ${dest}`);
    }
    await rename(tmpPath, dest);
    return { path: dest, bytes: st.size };
  } catch (err) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

/**
 * Generate an original image via Volcengine Ark Seedream (`images/generations`).
 */
export async function generateSeedreamImage({
  apiKey,
  model = DEFAULT_IMAGE_MODEL,
  prompt,
  outPath,
  size = '2560x1440',
  watermark = false,
}) {
  const submit = async (reqSize) => {
    const res = await fetch(ARK_IMAGES_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        prompt,
        size: reqSize,
        response_format: 'url',
        watermark: Boolean(watermark),
      }),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Image generation returned HTTP ${res.status}: ${text.slice(0, 400)}`);
    }
    return { ok: res.ok, status: res.status, json };
  };

  const startedAt = Date.now();
  let usedSize = size;
  let resp = await submit(usedSize);
  if (!resp.ok && usedSize !== '2K' && /size|dimension|resolution|pixel/i.test(JSON.stringify(resp.json))) {
    usedSize = '2K';
    resp = await submit(usedSize);
  }
  if (!resp.ok) {
    throw new Error(`Image generation failed (HTTP ${resp.status}): ${JSON.stringify(resp.json)}`);
  }

  const firstItem = Array.isArray(resp.json?.data) ? resp.json.data[0] : resp.json?.data;
  let saved;
  if (firstItem?.url) {
    saved = await downloadFileAtomic(firstItem.url, outPath, { requireMp4: false });
  } else if (firstItem?.b64_json) {
    saved = await writeBufferAtomic(Buffer.from(firstItem.b64_json, 'base64'), outPath);
  } else {
    throw new Error(`Image generation succeeded without url or b64_json: ${JSON.stringify(resp.json)}`);
  }

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  const sizeKb = (saved.bytes / 1024).toFixed(1);
  console.log(`[seedream] Image (${model}, ${usedSize}) saved in ${elapsedSec}s -> ${saved.path} (${sizeKb} KB)`);
  return {
    ok: true,
    model,
    size: usedSize,
    elapsedSeconds: Number(elapsedSec),
    ...saved,
  };
}

/**
 * Submit a video generation task to Volcengine Ark Seedance, poll until completion, and save the MP4.
 */
export async function generateSeedanceVideo({
  apiKey,
  model = DEFAULT_VIDEO_MODEL,
  prompt,
  firstFramePath = null,
  lastFramePath = null,
  outPath,
  duration = 5,
  resolution = '720p',
  ratio,
  cameraFixed = false,
  generateAudio = false,
  watermark = false,
  returnLastFrame = false,
  lastFrameOutPath = null,
}) {
  const content = [{ type: 'text', text: prompt }];
  if (firstFramePath) {
    content.push({
      type: 'image_url',
      image_url: { url: await encodeImageAsDataUri(firstFramePath) },
      role: 'first_frame',
    });
  }
  if (lastFramePath) {
    content.push({
      type: 'image_url',
      image_url: { url: await encodeImageAsDataUri(lastFramePath) },
      role: 'last_frame',
    });
  }

  const effectiveRatio = ratio || (firstFramePath || lastFramePath ? 'adaptive' : '16:9');
  const resLower = String(resolution || '720p').trim().toLowerCase();
  const resolutionCandidates = resLower === 'max' || resLower === 'auto'
    ? ['4k', '2k', '1080p']
    : [resolution];

  const submitTask = async (candidateResolution) => {
    /** @type {Record<string, any>} */
    const payload = {
      model,
      content,
      ratio: effectiveRatio,
      resolution: candidateResolution,
      duration,
      generate_audio: Boolean(generateAudio),
      watermark: Boolean(watermark),
    };
    if (cameraFixed) {
      payload.camera_fixed = true;
    }
    if (returnLastFrame) {
      payload.return_last_frame = true;
    }

    const postCreate = async () => {
      const res = await fetch(ARK_TASKS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`Create task returned HTTP ${res.status}: ${text.slice(0, 400)}`);
      }
      return { res, json };
    };

    let { res: createRes, json: createJson } = await postCreate();
    if (!createRes.ok && /watermark/i.test(JSON.stringify(createJson))) {
      delete payload.watermark;
      ({ res: createRes, json: createJson } = await postCreate());
    }
    if (!createRes.ok && 'camera_fixed' in payload && /camera_fixed/i.test(JSON.stringify(createJson))) {
      delete payload.camera_fixed;
      ({ res: createRes, json: createJson } = await postCreate());
    }
    return { createRes, createJson, usedResolution: candidateResolution };
  };

  const startedAt = Date.now();
  let createRes;
  let createJson;
  let usedResolution = resolutionCandidates[0];
  for (let i = 0; i < resolutionCandidates.length; i += 1) {
    const candidate = resolutionCandidates[i];
    ({ createRes, createJson, usedResolution } = await submitTask(candidate));
    if (createRes.ok && createJson?.id) {
      break;
    }
    const errStr = JSON.stringify(createJson);
    const canFallback =
      i + 1 < resolutionCandidates.length &&
      (createRes.status === 400 || createRes.status === 422) &&
      /resolution|invalidparameter/i.test(errStr);
    if (canFallback) {
      console.log(`[seedance] Resolution ${candidate} unsupported by model, falling back...`);
      continue;
    }
    break;
  }

  if (!createRes.ok || !createJson?.id) {
    throw new Error(`Create task failed (HTTP ${createRes.status}): ${JSON.stringify(createJson)}`);
  }

  const taskId = createJson.id;
  console.log(
    `[seedance] Task submitted: ${taskId} (ratio=${effectiveRatio}, duration=${duration}s, resolution=${usedResolution}, cameraFixed=${Boolean(cameraFixed)}, audio=${Boolean(generateAudio)}, returnLastFrame=${Boolean(returnLastFrame)})`
  );

  while (Date.now() - startedAt < MAX_WAIT_MS) {
    await sleep(POLL_INTERVAL_MS);
    const pollRes = await fetch(`${ARK_TASKS_URL}/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    const pollText = await pollRes.text();
    let pollJson;
    try {
      pollJson = JSON.parse(pollText);
    } catch {
      throw new Error(`Poll task ${taskId} returned non-JSON (HTTP ${pollRes.status})`);
    }
    if (!pollRes.ok) {
      throw new Error(`Poll task ${taskId} failed (HTTP ${pollRes.status}): ${JSON.stringify(pollJson)}`);
    }
    const status = pollJson.status;
    if (status === 'succeeded') {
      const videoUrl =
        pollJson?.content?.video_url ||
        (Array.isArray(pollJson?.content) ? pollJson.content.find((c) => c?.video_url)?.video_url : null);
      if (!videoUrl) {
        throw new Error(`Task ${taskId} succeeded without content.video_url: ${JSON.stringify(pollJson)}`);
      }
      const saved = await downloadFileAtomic(videoUrl, outPath, { requireMp4: true });
      let savedLastFrame = null;
      if (returnLastFrame && lastFrameOutPath) {
        const lastFrameUrl =
          pollJson?.content?.last_frame_url ||
          (Array.isArray(pollJson?.content) ? pollJson.content.find((c) => c?.last_frame_url)?.last_frame_url : null);
        if (!lastFrameUrl) {
          throw new Error(`Task ${taskId} succeeded without content.last_frame_url: ${JSON.stringify(pollJson)}`);
        }
        savedLastFrame = await downloadFileAtomic(lastFrameUrl, lastFrameOutPath, { requireMp4: false });
        const frameKb = (savedLastFrame.bytes / 1024).toFixed(1);
        console.log(`[seedance] Last frame saved: ${savedLastFrame.path} (${frameKb} KB)`);
      }

      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      const sizeMb = (saved.bytes / (1024 * 1024)).toFixed(2);
      console.log(`[seedance] Succeeded: ${taskId} in ${elapsedSec}s -> ${saved.path} (${sizeMb} MB)`);
      return {
        ok: true,
        taskId,
        status,
        elapsedSeconds: Number(elapsedSec),
        ...saved,
        lastFramePath: savedLastFrame?.path ?? null,
        lastFrameBytes: savedLastFrame?.bytes ?? null,
      };
    }
    if (status === 'failed' || status === 'cancelled' || status === 'expired') {
      throw new Error(`Task ${taskId} ended with status "${status}": ${JSON.stringify(pollJson.error || pollJson)}`);
    }
    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(0);
    console.log(`[seedance] Task ${taskId} status=${status} (${elapsedSec}s)...`);
  }

  throw new Error(`Task ${taskId} timed out after ${MAX_WAIT_MS / 1000}s`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const task = (args.task || 'loop').toLowerCase();
  const model = args.model || DEFAULT_VIDEO_MODEL;
  const imageModel = args['image-model'] || DEFAULT_IMAGE_MODEL;
  const resolution = args.resolution || '720p';
  const ratio = args.ratio || undefined;
  const cameraFixed = args['camera-fixed'] === 'true';
  const watermark = args.watermark === 'true';
  const size = args.size || '2560x1440';
  const apiKey = await loadSeedanceApiKey(ROOT_DIR);

  const defaultKeyframe = join(ROOT_DIR, 'assets', 'packs', 'starwind', 'preview.jpg');

  if (task === 'image') {
    const out = args.out || defaultKeyframe;
    await generateSeedreamImage({
      apiKey,
      model: imageModel,
      prompt: args.prompt || DEFAULT_PROMPTS.image,
      outPath: out,
      size,
      watermark,
    });
    return;
  }

  if (task === 'intro-first') {
    const out = args.out || join(ROOT_DIR, 'user', 'intro-first-raw.jpg');
    await generateSeedreamImage({
      apiKey,
      model: imageModel,
      prompt: args.prompt || DEFAULT_PROMPTS.introFirst,
      outPath: out,
      size,
      watermark,
    });
    return;
  }

  if (task === 'loop' || task === 'all') {
    const first = args.first || defaultKeyframe;
    const last = args.last || defaultKeyframe;
    const out = args.out || join(ROOT_DIR, 'assets', 'packs', 'starwind', 'loop.mp4');
    const duration = args.duration ? Number(args.duration) : 5;
    const audio = args.audio === 'true';
    await generateSeedanceVideo({
      apiKey,
      model,
      prompt: args.prompt || DEFAULT_PROMPTS.loop,
      firstFramePath: first,
      lastFramePath: last,
      outPath: out,
      duration,
      resolution,
      ratio,
      cameraFixed,
      generateAudio: audio,
      watermark,
    });
  }

  if (task === 'intro' || task === 'all') {
    const first = args['intro-first'] || args.first || null;
    const last = args['intro-last'] || args.last || null;
    const out = args['intro-out'] || args.out || join(ROOT_DIR, 'assets', 'packs', 'starwind', 'intro.mp4');
    const duration = args['intro-duration'] ? Number(args['intro-duration']) : (args.duration ? Number(args.duration) : 6);
    const audio = args.audio !== undefined ? args.audio === 'true' : true;
    const returnLastFrame = args['return-last-frame'] === 'true';
    const lastFrameOutPath = args['last-frame-out'] || null;
    await generateSeedanceVideo({
      apiKey,
      model,
      prompt: args.prompt || DEFAULT_PROMPTS.intro,
      firstFramePath: first,
      lastFramePath: last,
      outPath: out,
      duration,
      resolution,
      ratio,
      cameraFixed,
      generateAudio: audio,
      watermark,
      returnLastFrame,
      lastFrameOutPath,
    });
  }

  if (!['image', 'intro-first', 'loop', 'intro', 'all'].includes(task)) {
    throw new Error(`Unsupported --task "${task}". Use image, intro-first, loop, intro, or all.`);
  }
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main().catch((err) => {
    console.error(`[seedance] Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  });
}
