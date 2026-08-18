import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createEvidence } from '../../contracts/src/index.mjs';

const INTERESTING_EXIF_KEYS = /software|creator|artist|producer|generator|model|make|gps|location|history|documentid|instanceid|derivedfrom|digitalSourceType/i;
const AI_HINTS = /stable diffusion|midjourney|dall[·-]?e|openai|adobe firefly|generative fill|gemini|imagen|claude|comfyui|automatic1111|invokeai|fooocus|trainedalgorithmicmedia/i;

function parsePng(buffer) {
  const chunks = [];
  const text = [];
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (length > 64 * 1024 * 1024 || offset + 12 + length > buffer.length) break;
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    chunks.push(type);
    if (['tEXt','iTXt','zTXt'].includes(type)) {
      const decoded = data.toString('utf8').replace(/\0/g, ': ');
      text.push(decoded.slice(0, 4000));
    }
    offset += length + 12;
    if (type === 'IEND') break;
  }
  return { chunks, text };
}

function parsePdf(buffer) {
  const source = buffer.toString('latin1');
  const pick = name => {
    const match = source.match(new RegExp(`/${name}\\s*\\(([^)]{0,1000})\\)`, 'i'));
    return match?.[1]?.replace(/\\([()\\])/g, '$1') || null;
  };
  return {
    title: pick('Title'),
    author: pick('Author'),
    creator: pick('Creator'),
    producer: pick('Producer'),
    subject: pick('Subject'),
    pageMarkers: (source.match(/\/Type\s*\/Page\b/g) || []).length,
    hasXmp: /<x:xmpmeta|<rdf:RDF/i.test(source)
  };
}

function parseIsoBmff(buffer) {
  if (buffer.length < 16 || buffer.subarray(4,8).toString('ascii') !== 'ftyp') return null;
  return {
    majorBrand: buffer.subarray(8,12).toString('ascii'),
    minorVersion: buffer.readUInt32BE(12),
    compatibleBrands: buffer.subarray(16, Math.min(buffer.length, 64)).toString('ascii').match(/.{1,4}/g) || []
  };
}

function parseJpegText(buffer) {
  const source = buffer.toString('latin1');
  const segments = [];
  for (const marker of ['Exif','http://ns.adobe.com/xap/1.0/','Photoshop 3.0','ICC_PROFILE']) {
    if (source.includes(marker)) segments.push(marker);
  }
  const snippets = [];
  for (const re of [/<x:xmpmeta[\s\S]{0,20000}<\/x:xmpmeta>/i, /<rdf:RDF[\s\S]{0,20000}<\/rdf:RDF>/i]) {
    const m = source.match(re); if (m) snippets.push(m[0].slice(0,20000));
  }
  return { segments, xmpSnippets: snippets };
}

function runExifTool(path) {
  const result = spawnSync('exiftool', ['-json','-G1','-s','-charset','filename=UTF8', path], {
    encoding: 'utf8', timeout: 15000, maxBuffer: 8 * 1024 * 1024, windowsHide: true
  });
  if (result.error || result.status !== 0) return null;
  try {
    const parsed = JSON.parse(result.stdout);
    const record = parsed?.[0] || {};
    const filtered = {};
    for (const [key, value] of Object.entries(record)) {
      if (INTERESTING_EXIF_KEYS.test(key)) filtered[key] = value;
    }
    return filtered;
  } catch { return null; }
}

export async function scanMetadata({ path, buffer, mime, filename }) {
  const raw = { mime, filename, bytes: buffer.length };
  const signals = [];

  if (mime === 'image/png') {
    raw.png = parsePng(buffer);
    for (const value of raw.png.text) if (AI_HINTS.test(value)) signals.push({ type: 'ai_hint', source: 'PNG text chunk', value: value.slice(0,500) });
  } else if (mime === 'application/pdf') {
    raw.pdf = parsePdf(buffer);
    for (const [key, value] of Object.entries(raw.pdf)) if (typeof value === 'string' && AI_HINTS.test(value)) signals.push({ type: 'ai_hint', source: `PDF ${key}`, value });
  } else if (mime === 'image/jpeg') {
    raw.jpeg = parseJpegText(buffer);
    for (const value of raw.jpeg.xmpSnippets) if (AI_HINTS.test(value)) signals.push({ type: 'ai_hint', source: 'JPEG XMP', value: value.slice(0,500) });
  } else if (mime.startsWith('video/') || mime.startsWith('audio/') || mime === 'image/avif' || mime === 'image/heic') {
    raw.isobmff = parseIsoBmff(buffer);
  }

  if (path) {
    const exif = runExifTool(path);
    if (exif) {
      raw.exiftool = exif;
      for (const [key, value] of Object.entries(exif)) {
        const text = typeof value === 'string' ? value : JSON.stringify(value);
        if (AI_HINTS.test(text)) signals.push({ type: 'ai_hint', source: `ExifTool ${key}`, value: text.slice(0,500) });
        if (/gps|location/i.test(key)) signals.push({ type: 'sensitive_metadata', source: `ExifTool ${key}`, value: '[redacted in summary]' });
      }
    } else {
      raw.exiftool = { available: false };
    }
  }

  const status = signals.length ? 'detected' : 'not_detected';
  return createEvidence({
    id: 'metadata.container',
    method: 'metadata',
    evidenceClass: 'metadata',
    status,
    title: signals.length ? `${signals.length} metadata signal(s) found` : 'No AI-related metadata signal found',
    explanation: signals.length
      ? 'The file contains software, generator, provenance-adjacent, or sensitive metadata signals. Metadata can be edited or removed and is supporting evidence only.'
      : 'No recognized AI-related metadata string was found in the inspected container fields.',
    limitations: [
      'Metadata can be removed, rewritten, or copied between files.',
      'A metadata software name does not prove that a particular feature generated the content.',
      'Absence of metadata does not prove human authorship.'
    ],
    raw: { ...raw, signals }
  });
}

export async function readForMetadata(path, maxBytes = 128 * 1024 * 1024) {
  const data = await readFile(path);
  if (data.length > maxBytes) throw new Error(`File exceeds metadata scan limit of ${maxBytes} bytes.`);
  return data;
}
