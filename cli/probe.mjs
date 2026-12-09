/**
 * Read-only Antigravity live DOM, CSS custom property, Shadow DOM, and iframe/webview probe.
 * @module cli/probe
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CdpSession, listTargets } from '../core/cdp.mjs';
import { runSmokeTest } from '../core/injector.mjs';
import { antigravityAdapter } from '../hosts/antigravity/adapter.mjs';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const READONLY_PROBE_EXPRESSION = `(() => {
  const root = document.documentElement;
  const body = document.body;
  const rootComputed = root ? getComputedStyle(root) : null;

  // 1. Collect all CSS custom properties (--*) from inline styles and readable stylesheets
  const varSet = new Set();
  const collectStyleDecl = (style) => {
    if (!style) return;
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      if (prop && prop.startsWith('--')) varSet.add(prop);
    }
  };

  collectStyleDecl(root?.style);
  collectStyleDecl(body?.style);

  const walkRules = (rules) => {
    if (!rules) return;
    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      if (rule.style) collectStyleDecl(rule.style);
      if (rule.cssRules) walkRules(rule.cssRules);
    }
  };

  let readableStylesheets = 0;
  let blockedStylesheets = 0;
  for (const sheet of Array.from(document.styleSheets || [])) {
    try {
      const rules = sheet.cssRules;
      readableStylesheets++;
      walkRules(rules);
    } catch {
      blockedStylesheets++;
    }
  }

  /** @type {Record<string, string>} */
  const cssVariables = {};
  /** @type {Record<string, number>} */
  const prefixCounts = {};
  for (const name of Array.from(varSet).sort()) {
    const val = rootComputed ? rootComputed.getPropertyValue(name).trim() : '';
    cssVariables[name] = val;
    const match = name.match(/^(--[a-zA-Z0-9]+-)/);
    const prefix = match ? match[1] : '--(other)';
    prefixCounts[prefix] = (prefixCounts[prefix] || 0) + 1;
  }

  // 2. Open Shadow DOM inventory
  let shadowRootCount = 0;
  let shadowWithStyleCount = 0;
  let maxShadowDepth = 0;
  const shadowHostSamples = [];

  const scanShadow = (container, depth) => {
    if (!container || !container.querySelectorAll) return;
    const all = container.querySelectorAll('*');
    for (let i = 0; i < all.length; i++) {
      const el = all[i];
      if (el.shadowRoot) {
        shadowRootCount++;
        const nextDepth = depth + 1;
        if (nextDepth > maxShadowDepth) maxShadowDepth = nextDepth;
        const hasStyle = el.shadowRoot.querySelectorAll('style, link[rel="stylesheet"]').length > 0;
        if (hasStyle) shadowWithStyleCount++;
        if (shadowHostSamples.length < 15) {
          shadowHostSamples.push({
            tag: el.tagName.toLowerCase(),
            id: el.id || null,
            className: typeof el.className === 'string' ? el.className.slice(0, 120) : '',
            hasStyle,
            depth: nextDepth,
          });
        }
        scanShadow(el.shadowRoot, nextDepth);
      }
    }
  };
  scanShadow(document, 0);

  // 3. iframe & webview inventory
  const frames = [];
  for (const el of Array.from(document.querySelectorAll('iframe, webview'))) {
    const tag = el.tagName.toLowerCase();
    const src = el.getAttribute('src') || '';
    let origin = null;
    try {
      if (src) origin = new URL(src, location.href).origin;
    } catch {
      origin = null;
    }
    let sameOriginAccessible = false;
    if (tag === 'iframe') {
      try {
        sameOriginAccessible = Boolean(el.contentDocument && el.contentDocument.documentElement);
      } catch {
        sameOriginAccessible = false;
      }
    }
    frames.push({
      tag,
      id: el.id || null,
      className: typeof el.className === 'string' ? el.className.slice(0, 120) : '',
      src: src.slice(0, 200),
      origin,
      sameOriginAccessible,
    });
  }

  // 4. Existing <style> and <link rel="stylesheet"> markers (for plugin coexistence)
  const styleElements = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((el) => {
      const dataAttrs = {};
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.startsWith('data-')) dataAttrs[attr.name] = attr.value;
      }
      return {
        tag: el.tagName.toLowerCase(),
        id: el.id || null,
        href: el.getAttribute('href') || null,
        dataAttrs,
        length: el.tagName === 'STYLE' ? (el.textContent?.length || 0) : null,
      };
    })
    .filter((item) => item.id || Object.keys(item.dataAttrs).length > 0 || item.href);

  return {
    title: document.title,
    url: location.href,
    htmlClasses: Array.from(root?.classList || []),
    htmlDataset: { ...(root?.dataset || {}) },
    bodyClasses: Array.from(body?.classList || []),
    rootComputedStyle: rootComputed
      ? {
          backgroundColor: rootComputed.backgroundColor,
          color: rootComputed.color,
          fontFamily: rootComputed.fontFamily,
          fontSize: rootComputed.fontSize,
          colorScheme: rootComputed.colorScheme,
        }
      : null,
    stylesheets: {
      readable: readableStylesheets,
      blocked: blockedStylesheets,
    },
    cssVariableCount: Object.keys(cssVariables).length,
    cssVariablePrefixCounts: prefixCounts,
    cssVariables,
    shadowDom: {
      count: shadowRootCount,
      withStyleCount: shadowWithStyleCount,
      maxDepth: maxShadowDepth,
      samples: shadowHostSamples,
    },
    frames,
    styleElements,
  };
})()`;

/**
 * Run a read-only live probe against running Antigravity CDP page targets.
 * @param {{ smokeTest?: boolean, outPath?: string }} [options]
 * @returns {Promise<import('../core/types.mjs').ProbeReport & Record<string, any>>}
 */
export async function runProbe({ smokeTest = false, outPath } = {}) {
  const reportPath = outPath ?? resolve(ROOT_DIR, 'user', 'probe-report.json');
  const env = await antigravityAdapter.detectEnvironment();

  if (!env.cdpEndpoint.ok || !env.cdpEndpoint.port) {
    throw new Error(
      `CDP endpoint unavailable (${env.cdpEndpoint.reason ?? 'unknown'}). Expected ${env.cdpEndpoint.filePath}`
    );
  }

  const allTargets = await listTargets(env.cdpEndpoint.port);
  const pageTargets = antigravityAdapter.filterTargets(allTargets);

  if (pageTargets.length === 0) {
    throw new Error(
      `No debuggable Antigravity page targets found on port ${env.cdpEndpoint.port} (${allTargets.length} total targets).`
    );
  }

  const probedTargets = [];
  let smokeResult = null;

  for (let i = 0; i < pageTargets.length; i++) {
    const target = pageTargets[i];
    const session = new CdpSession(/** @type {string} */ (target.webSocketDebuggerUrl));
    try {
      await session.connect({ timeoutMs: 5000 });
      const snapshot = await session.evaluate(READONLY_PROBE_EXPRESSION, { timeoutMs: 8000 });
      let targetSmoke = null;
      if (smokeTest && i === 0) {
        targetSmoke = await runSmokeTest(session);
        smokeResult = targetSmoke;
      }
      probedTargets.push({
        targetId: target.id,
        type: target.type,
        title: target.title,
        url: target.url,
        ok: true,
        snapshot,
        smokeTest: targetSmoke,
      });
    } catch (err) {
      probedTargets.push({
        targetId: target.id,
        type: target.type,
        title: target.title,
        url: target.url,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      await session.close();
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    host: antigravityAdapter.id,
    environment: {
      platform: env.platform,
      userDataDir: env.userDataDir,
      executablePath: env.executablePath,
      cdpPort: env.cdpEndpoint.port,
      shortcutCount: env.shortcuts.length,
      siblingPlugins: env.siblingPlugins,
    },
    totalCdpTargets: allTargets.length,
    matchedPageTargetCount: pageTargets.length,
    smokeTest: smokeResult,
    targets: probedTargets,
  };

  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  return { reportPath, report };
}
