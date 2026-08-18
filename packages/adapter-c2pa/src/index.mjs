import { spawnSync } from 'node:child_process';
import { createEvidence } from '../../contracts/src/index.mjs';

const AI_TERMS = [
  'trainedalgorithmicmedia', 'generativeai', 'compositewithtrainedalgorithmicmedia',
  'algorithmicallyenhanced', 'ai-generated', 'ai generated', 'synthetic'
];

function textIncludesAi(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  const normalized = text.toLowerCase().replace(/[^a-z0-9-]+/g, '');
  return AI_TERMS.some(term => normalized.includes(term.replace(/[^a-z0-9-]+/g, '')));
}

function collectByKey(value, matcher, output = [], seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return output;
  if (seen.has(value)) return output;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) collectByKey(item, matcher, output, seen);
    return output;
  }
  for (const [key, item] of Object.entries(value)) {
    if (matcher(key)) output.push(item);
    collectByKey(item, matcher, output, seen);
  }
  return output;
}

function summarizeValidation(raw) {
  const statuses = collectByKey(raw, key => /validation.?status|validation.?result|status/i.test(key)).flat(Infinity);
  const lines = statuses.map(value => typeof value === 'string' ? value : JSON.stringify(value)).filter(Boolean);
  const invalid = lines.some(line => /invalid|mismatch|failure|error|tamper|hard.?binding/i.test(line));
  const valid = lines.some(line => /valid|success|trusted|claimSignature|asset.?hash/i.test(line)) && !invalid;
  return { valid, invalid, lines: lines.slice(0, 100) };
}

function normalizeManifest(raw, source, embedded, remoteUrl) {
  const active = raw?.active_manifest || raw?.activeManifest || raw?.active_manifest_label || null;
  const validation = summarizeValidation(raw);
  const aiAssertion = textIncludesAi(raw);
  const actions = collectByKey(raw, key => /actions?/i.test(key)).flat(Infinity).slice(0, 100);
  const ingredients = collectByKey(raw, key => /ingredients?/i.test(key)).flat(Infinity).slice(0, 100);
  const issuerValues = collectByKey(raw, key => /issuer|subject|organization/i.test(key)).flat(Infinity);
  const issuer = issuerValues.find(value => typeof value === 'string') || null;
  const manifestPresent = Boolean(active || raw?.manifests || raw?.activeManifest || raw?.claim_generator || raw?.claimGenerator);
  return {
    source,
    manifestPresent,
    activeManifest: typeof active === 'string' ? active : null,
    embedded: Boolean(embedded),
    remoteUrl: remoteUrl || null,
    assetBindingValid: validation.invalid ? false : validation.valid ? true : null,
    claimSignatureValid: validation.invalid ? false : validation.valid ? true : null,
    signerTrusted: /trusted/i.test(validation.lines.join(' ')) ? true : null,
    issuer,
    aiAssertion,
    actions,
    ingredients,
    validationLines: validation.lines,
    raw
  };
}

async function scanWithNodeSdk(path) {
  let sdk;
  try { sdk = await import('@contentauth/c2pa-node'); }
  catch { return null; }
  if (!sdk?.Reader?.fromAsset) return null;
  let reader;
  try {
    reader = await sdk.Reader.fromAsset({ path }, {
      verify: { verify_after_reading: true, verify_trust: true, ocsp_fetch: false }
    });
    const rawJson = reader.json();
    const raw = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    let active = null;
    try { active = reader.getActive?.(); } catch {}
    if (active && !raw.activeManifest) raw.activeManifest = active;
    let embedded = null; let remoteUrl = null;
    try { embedded = reader.isEmbedded?.(); } catch {}
    try { remoteUrl = reader.remoteUrl?.(); } catch {}
    return normalizeManifest(raw, '@contentauth/c2pa-node', embedded, remoteUrl);
  } finally {
    try { reader?.free?.(); } catch {}
  }
}

function scanWithCli(path) {
  const attempts = [
    ['--detailed', path], [path, '--detailed'], [path]
  ];
  for (const args of attempts) {
    const result = spawnSync('c2patool', args, { encoding: 'utf8', timeout: 30000, maxBuffer: 32 * 1024 * 1024, windowsHide: true });
    if (result.error || result.status !== 0 || !result.stdout?.trim()) continue;
    const start = result.stdout.indexOf('{');
    if (start < 0) continue;
    try {
      const raw = JSON.parse(result.stdout.slice(start));
      return normalizeManifest(raw, 'c2patool', null, null);
    } catch {}
  }
  return null;
}

function markerScan(buffer) {
  const sample = buffer.toString('latin1').toLowerCase();
  const markers = ['c2pa', 'jumb', 'jumd', 'content credentials', 'c2pa.actions', 'trainedalgorithmicmedia']
    .filter(marker => sample.includes(marker));
  return [...new Set(markers)];
}

export async function scanC2pa({ path, buffer, allowRemoteManifests = false }) {
  let normalized = null;
  let sdkError = null;
  if (path) {
    try { normalized = await scanWithNodeSdk(path); }
    catch (error) { sdkError = error instanceof Error ? error.message : String(error); }
    if (!normalized) normalized = scanWithCli(path);
  }

  if (normalized?.manifestPresent) {
    const invalid = normalized.assetBindingValid === false || normalized.claimSignatureValid === false;
    const status = invalid ? 'invalid' : 'valid';
    const title = invalid
      ? 'C2PA provenance validation failed'
      : normalized.aiAssertion
        ? 'Verified C2PA provenance with AI involvement assertion'
        : 'Verified C2PA provenance found';
    return createEvidence({
      id: 'c2pa.content-credentials',
      method: 'c2pa',
      evidenceClass: 'cryptographic',
      status,
      title,
      explanation: invalid
        ? 'A C2PA manifest was found, but the available validator reported an integrity, signature, or binding failure.'
        : normalized.aiAssertion
          ? 'A C2PA-aware validator found a manifest and an AI-related digital source or action assertion.'
          : 'A C2PA-aware validator found a manifest. No recognized AI assertion was identified in the normalized data.',
      limitations: [
        'A cryptographically valid signature and a signer recognized by a trust list are separate properties.',
        'C2PA records provenance claims; it does not prove that every visible element was generated by AI.',
        ...(allowRemoteManifests ? [] : ['Remote manifest fetching is disabled unless explicitly enabled.'])
      ],
      detectorVersion: normalized.source,
      raw: normalized
    });
  }

  const markers = markerScan(buffer);
  if (markers.length) {
    return createEvidence({
      id: 'c2pa.content-credentials',
      method: 'c2pa',
      evidenceClass: 'cryptographic',
      status: 'unavailable',
      title: 'Possible C2PA/JUMBF marker found; validator unavailable',
      explanation: 'The binary contains C2PA- or JUMBF-related marker strings, but no supported validator produced a cryptographic result.',
      limitations: [
        'Marker strings alone do not establish that a valid manifest exists.',
        'Install @contentauth/c2pa-node or c2patool to obtain a cryptographic validation result.',
        'Absence of a validated credential does not prove human authorship.'
      ],
      raw: { markers, sdkError }
    });
  }

  return createEvidence({
    id: 'c2pa.content-credentials',
    method: 'c2pa',
    evidenceClass: 'cryptographic',
    status: normalized ? 'not_detected' : 'unavailable',
    title: normalized ? 'No C2PA manifest found' : 'C2PA validator not installed',
    explanation: normalized
      ? 'A supported validator completed without finding an active C2PA manifest.'
      : 'MarkProbe could not load @contentauth/c2pa-node or c2patool. A conservative marker scan found no C2PA signal.',
    limitations: [
      'No C2PA credential found does not mean the content was created by a human.',
      ...(normalized ? [] : ['Install the optional C2PA dependency for authoritative parsing and validation.'])
    ],
    raw: { markers: [], sdkError }
  });
}
