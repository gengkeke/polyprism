/**
 * Chrome DevTools Protocol (CDP) discovery and WebSocket session client (Node >= 22).
 * @module core/cdp
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Parse the contents of Electron/Chromium's `DevToolsActivePort` file.
 * Line 1: port number; Line 2: WebSocket path (e.g. `/devtools/browser/<uuid>`).
 * @param {string} rawText
 * @returns {{ port: number, wsPath: string }}
 */
export function parseDevToolsActivePort(rawText) {
  if (typeof rawText !== 'string') {
    throw new TypeError('DevToolsActivePort content must be a string.');
  }
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error('Malformed DevToolsActivePort: expected port on line 1 and ws path on line 2.');
  }

  const port = Number.parseInt(lines[0], 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65535 || String(port) !== lines[0]) {
    throw new Error(`Malformed DevToolsActivePort port: "${lines[0]}"`);
  }

  const wsPath = lines[1];
  if (!wsPath.startsWith('/')) {
    throw new Error(`Malformed DevToolsActivePort wsPath: "${wsPath}"`);
  }

  return { port, wsPath };
}

/**
 * Read `<userDataDir>/DevToolsActivePort` and detect `missing_opt_in_flag`.
 * @param {string} userDataDir
 * @returns {Promise<import('./types.mjs').CdpEndpoint>}
 */
export async function readDevToolsActivePort(userDataDir) {
  const filePath = join(userDataDir, 'DevToolsActivePort');
  try {
    const raw = await readFile(filePath, 'utf8');
    const { port, wsPath } = parseDevToolsActivePort(raw);
    return {
      ok: true,
      port,
      wsPath,
      browserWsUrl: `ws://127.0.0.1:${port}${wsPath}`,
      filePath,
    };
  } catch (err) {
    if (err && typeof err === 'object' && /** @type {{ code?: string }} */ (err).code === 'ENOENT') {
      return {
        ok: false,
        reason: 'missing_opt_in_flag',
        filePath,
      };
    }
    return {
      ok: false,
      reason: err instanceof Error ? err.message : String(err),
      filePath,
    };
  }
}

/**
 * Query `/json/list` on a local CDP port.
 * @param {number} port
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<import('./types.mjs').CdpTarget[]>}
 */
export async function listTargets(port, { timeoutMs = 3000 } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`CDP /json/list failed with HTTP ${res.status}`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

/**
 * Select debuggable page targets, filtering out DevTools and browser internal URLs by default.
 * @param {import('./types.mjs').CdpTarget[]} targets
 * @param {(target: import('./types.mjs').CdpTarget) => boolean} [predicate]
 * @returns {import('./types.mjs').CdpTarget[]}
 */
export function selectPageTargets(targets, predicate) {
  if (!Array.isArray(targets)) return [];
  return targets.filter((target) => {
    if (!target || typeof target.webSocketDebuggerUrl !== 'string') return false;
    if (predicate) return predicate(target);
    if (target.type !== 'page') return false;
    const url = target.url ?? '';
    if (
      url.startsWith('devtools://') ||
      url.startsWith('chrome://') ||
      url.startsWith('chrome-extension://')
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Lightweight CDP WebSocket client built on Node 24's global `WebSocket`.
 */
export class CdpSession {
  #wsUrl;
  /** @type {WebSocket | null} */
  #ws = null;
  #nextId = 1;
  /** @type {Map<number, { resolve: (val: unknown) => void, reject: (err: Error) => void, timer: ReturnType<typeof setTimeout> }>} */
  #pending = new Map();
  /** @type {Map<string, Set<(params: unknown) => void>>} */
  #listeners = new Map();
  #closed = false;

  /**
   * @param {string} wsUrl
   */
  constructor(wsUrl) {
    this.#wsUrl = wsUrl;
  }

  /**
   * Open the CDP WebSocket connection.
   * @param {{ timeoutMs?: number }} [options]
   * @returns {Promise<void>}
   */
  connect({ timeoutMs = 5000 } = {}) {
    if (this.#ws) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.#wsUrl);
      this.#ws = ws;
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error(`CDP WebSocket connect timeout (${timeoutMs}ms): ${this.#wsUrl}`));
      }, timeoutMs);

      const onOpen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };

      const onError = (event) => {
        const message =
          event && typeof event === 'object' && 'message' in event
            ? String(event.message)
            : 'WebSocket connection error';
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`CDP WebSocket error (${this.#wsUrl}): ${message}`));
        }
      };

      const onMessage = (event) => {
        let payload;
        try {
          payload = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (typeof payload.id === 'number') {
          const entry = this.#pending.get(payload.id);
          if (!entry) return;
          this.#pending.delete(payload.id);
          clearTimeout(entry.timer);
          if (payload.error) {
            entry.reject(
              new Error(
                `CDP error ${payload.error.code ?? ''}: ${payload.error.message ?? JSON.stringify(payload.error)}`
              )
            );
          } else {
            entry.resolve(payload.result);
          }
          return;
        }
        if (typeof payload.method === 'string') {
          const handlers = this.#listeners.get(payload.method);
          if (handlers) {
            for (const fn of handlers) {
              try {
                fn(payload.params);
              } catch {
                // listener errors should not break dispatch
              }
            }
          }
        }
      };

      const onClose = () => {
        this.#closed = true;
        for (const [id, entry] of this.#pending.entries()) {
          clearTimeout(entry.timer);
          entry.reject(new Error(`CDP WebSocket closed before response for command ${id}`));
        }
        this.#pending.clear();
      };

      ws.addEventListener('open', onOpen, { once: true });
      ws.addEventListener('error', onError);
      ws.addEventListener('message', onMessage);
      ws.addEventListener('close', onClose, { once: true });
    });
  }

  /**
   * Subscribe to a CDP event.
   * @param {string} event
   * @param {(params: unknown) => void} handler
   * @returns {() => void} Unsubscribe callback
   */
  on(event, handler) {
    let set = this.#listeners.get(event);
    if (!set) {
      set = new Set();
      this.#listeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  /**
   * Send a CDP method call and await its result.
   * @param {string} method
   * @param {Record<string, unknown>} [params]
   * @param {{ timeoutMs?: number }} [options]
   * @returns {Promise<any>}
   */
  send(method, params = {}, { timeoutMs = 5000 } = {}) {
    if (!this.#ws || this.#closed || this.#ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`CDP session is not open for "${method}".`));
    }
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`CDP command "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.#pending.set(id, { resolve, reject, timer });
      this.#ws?.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * Evaluate a JS expression in the page context and return its serialized value.
   * @param {string} expression
   * @param {{ awaitPromise?: boolean, timeoutMs?: number }} [options]
   * @returns {Promise<any>}
   */
  async evaluate(expression, { awaitPromise = true, timeoutMs = 5000 } = {}) {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise,
      },
      { timeoutMs }
    );
    if (res?.exceptionDetails) {
      const text =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Runtime.evaluate exception';
      throw new Error(text);
    }
    return res?.result?.value;
  }

  /**
   * Close the CDP WebSocket connection and clean up pending timers.
   * @returns {Promise<void>}
   */
  async close() {
    if (!this.#ws) return;
    const ws = this.#ws;
    this.#closed = true;
    for (const [id, entry] of this.#pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(`CDP session closed before response for command ${id}`));
    }
    this.#pending.clear();
    this.#listeners.clear();

    if (ws.readyState === WebSocket.CLOSED) return;
    await new Promise((resolve) => {
      const done = () => resolve();
      ws.addEventListener('close', done, { once: true });
      try {
        ws.close();
      } catch {
        resolve();
      }
      setTimeout(resolve, 300);
    });
  }
}
