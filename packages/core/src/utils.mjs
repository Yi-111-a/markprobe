import { createHash } from 'node:crypto';
import { access, readFile, stat } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { extname } from 'node:path';

export function sha256(input) {
  return createHash('sha256').update(input).digest('hex');
}

export async function fileSha256(path) {
  const data = await readFile(path);
  return sha256(data);
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function truncate(value, max = 500) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export async function executableExists(command) {
  const paths = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':');
  const suffixes = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
  for (const base of paths) {
    for (const suffix of suffixes) {
      try {
        await access(`${base}/${command}${suffix}`, fsConstants.X_OK);
        return true;
      } catch {}
    }
  }
  return false;
}

export async function describeFile(path) {
  const info = await stat(path);
  return {
    name: path.split(/[\\/]/).pop(),
    extension: extname(path).toLowerCase(),
    bytes: info.size,
    modifiedAt: info.mtime.toISOString()
  };
}

export function safeJsonParse(text) {
  try { return { ok: true, value: JSON.parse(text) }; }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
}

export function estimateTokens(text) {
  const chars = [...text].length;
  const words = text.trim() ? text.trim().split(/\s+/u).length : 0;
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/gu) || []).length;
  return {
    approximate: Math.max(1, Math.round((chars - cjk) / 4 + cjk * 1.2)),
    characters: chars,
    words
  };
}
