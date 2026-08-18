import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { REPORT_SCHEMA, VERSION, PROVIDER_REGISTRY, validateReport } from '../../contracts/src/index.mjs';
import { scanC2pa } from '../../adapter-c2pa/src/index.mjs';
import { scanMetadata } from '../../adapter-metadata/src/index.mjs';
import { scanUnicode } from '../../adapter-unicode/src/index.mjs';
import { detectClaudeWatermark } from '../../provider-anthropic/src/index.mjs';
import { detectLocalSynthId } from '../../provider-synthid/src/index.mjs';
import { aggregateEvidence } from './aggregate.mjs';
import { sha256, estimateTokens } from './utils.mjs';
import { sniffMime, isTextMime } from './mime.mjs';

export { PROVIDER_REGISTRY };
export { validateReport } from '../../contracts/src/index.mjs';
export { sniffMime, isTextMime } from './mime.mjs';

const DEFAULT_MAX_BYTES = Number(process.env.MARKPROBE_MAX_UPLOAD_BYTES || 100 * 1024 * 1024);

function textInputSummary(text, name = 'pasted-text.txt') {
  const tokenEstimate = estimateTokens(text);
  return {
    kind: 'text', name, mime: 'text/plain', bytes: Buffer.byteLength(text),
    sha256: sha256(text), textCharacters: tokenEstimate.characters,
    tokenEstimates: { approximate: tokenEstimate.approximate, words: tokenEstimate.words }
  };
}

function reportFor(input, evidence, command) {
  const { sorted, summary } = aggregateEvidence(evidence);
  const report = {
    schema: REPORT_SCHEMA,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    input,
    summary,
    evidence: sorted,
    reproducibility: {
      command,
      markprobeVersion: VERSION,
      registryVersion: '2026-08-18'
    }
  };
  const validation = validateReport(report);
  if (!validation.valid) throw new Error(`Generated report failed validation: ${validation.errors.join('; ')}`);
  return report;
}

export async function scanText(text, options = {}) {
  if (typeof text !== 'string') throw new TypeError('scanText requires a string.');
  const maxChars = options.maxChars ?? 2_000_000;
  if ([...text].length > maxChars) throw new Error(`Text exceeds limit of ${maxChars} characters.`);
  const evidence = [scanUnicode(text)];
  if (options.includeClaude !== false) evidence.push(await detectClaudeWatermark(text, options.anthropic));
  if (options.includeSynthId !== false) evidence.push(await detectLocalSynthId(text, options.synthid));
  return reportFor(
    textInputSummary(text, options.name),
    evidence,
    `markprobe scan --text <redacted:${[...text].length}-chars>`
  );
}

export async function scanBuffer(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (buffer.length > maxBytes) throw new Error(`Input exceeds limit of ${maxBytes} bytes.`);
  const name = options.name || 'upload.bin';
  const mime = options.mime || sniffMime(buffer, name);
  const input = {
    kind: 'file', name, mime, bytes: buffer.length, sha256: sha256(buffer)
  };
  const evidence = [];
  if (options.path || options.enableC2paMarkerScan !== false) {
    evidence.push(await scanC2pa({ path: options.path, buffer, allowRemoteManifests: Boolean(options.allowRemoteManifests) }));
  }
  evidence.push(await scanMetadata({ path: options.path, buffer, mime, filename: name }));

  if (isTextMime(mime)) {
    const text = buffer.toString('utf8');
    const tokens = estimateTokens(text);
    input.textCharacters = tokens.characters;
    input.tokenEstimates = { approximate: tokens.approximate, words: tokens.words };
    evidence.push(scanUnicode(text));
    if (options.includeClaude !== false) evidence.push(await detectClaudeWatermark(text, options.anthropic));
    if (options.includeSynthId !== false) evidence.push(await detectLocalSynthId(text, options.synthid));
  }

  return reportFor(input, evidence, options.path ? `markprobe scan ${JSON.stringify(options.path)}` : `markprobe scan ${JSON.stringify(name)}`);
}

export async function scanFile(path, options = {}) {
  const fileInfo = await stat(path);
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (!fileInfo.isFile()) throw new Error('Input path is not a file.');
  if (fileInfo.size > maxBytes) throw new Error(`File exceeds limit of ${maxBytes} bytes.`);
  const buffer = await readFile(path);
  return scanBuffer(buffer, { ...options, path, name: options.name || basename(path) });
}

export function providerStatus() {
  return PROVIDER_REGISTRY.map(provider => ({
    ...provider,
    configured: provider.id === 'anthropic.claude.text-watermark'
      ? Boolean(process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL && process.env.MARKPROBE_ANTHROPIC_DETECTOR_TOKEN)
      : provider.id === 'synthid.local.known-key'
        ? Boolean(process.env.MARKPROBE_SYNTHID_URL)
        : true
  }));
}
