/**
 * Idempotent marker-block utilities for coexisting inside user/custom.css.
 * @module core/markers
 */

export const MARKER_START = '/* __POLYPRISM_START__ */';
export const MARKER_END = '/* __POLYPRISM_END__ */';

/**
 * Insert or replace the managed marker block in a CSS file while preserving user rules.
 * @param {string} existing
 * @param {string} content
 * @param {string} [start]
 * @param {string} [end]
 * @returns {string}
 */
export function upsertMarkerBlock(existing, content, start = MARKER_START, end = MARKER_END) {
  const normalizedExisting = (existing ?? '').replace(/\r\n/g, '\n');
  const trimmedContent = (content ?? '').replace(/\r\n/g, '\n').trim();
  const block = `${start}\n${trimmedContent}\n${end}`;

  const startIdx = normalizedExisting.indexOf(start);
  const endIdx = normalizedExisting.indexOf(end, startIdx >= 0 ? startIdx + start.length : 0);

  if (startIdx !== -1 && endIdx !== -1) {
    const before = normalizedExisting.slice(0, startIdx).replace(/\s+$/, '');
    const after = normalizedExisting.slice(endIdx + end.length).replace(/^\s+/, '');
    const parts = [];
    if (before) parts.push(before);
    parts.push(block);
    if (after) parts.push(after);
    return `${parts.join('\n\n')}\n`;
  }

  const base = normalizedExisting.replace(/\s+$/, '');
  if (!base) {
    return `${block}\n`;
  }
  return `${base}\n\n${block}\n`;
}

/**
 * Remove the managed marker block from a CSS file while preserving surrounding user rules.
 * @param {string} existing
 * @param {string} [start]
 * @param {string} [end]
 * @returns {string}
 */
export function removeMarkerBlock(existing, start = MARKER_START, end = MARKER_END) {
  const normalizedExisting = (existing ?? '').replace(/\r\n/g, '\n');
  const startIdx = normalizedExisting.indexOf(start);
  if (startIdx === -1) return normalizedExisting;

  const endIdx = normalizedExisting.indexOf(end, startIdx + start.length);
  if (endIdx === -1) return normalizedExisting;

  const before = normalizedExisting.slice(0, startIdx).replace(/\s+$/, '');
  const after = normalizedExisting.slice(endIdx + end.length).replace(/^\s+/, '');

  if (!before && !after) return '';
  if (!before) return `${after}\n`;
  if (!after) return `${before}\n`;
  return `${before}\n\n${after}\n`;
}
