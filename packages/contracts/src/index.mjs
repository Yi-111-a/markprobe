/** @typedef {'cryptographic'|'keyed_watermark'|'metadata'|'heuristic'} EvidenceClass */
/** @typedef {'detected'|'not_detected'|'valid'|'invalid'|'insufficient'|'unavailable'|'unsupported'|'error'} EvidenceStatus */

export const REPORT_SCHEMA = 'markprobe.report.v1';
export const VERSION = '1.0.0';

export const PROVIDER_REGISTRY = Object.freeze([
  {
    id: 'c2pa',
    name: 'C2PA Content Credentials',
    method: 'signed provenance',
    generationStatus: 'active',
    detectionStatus: 'available_when_sdk_or_c2patool_installed',
    adapterStatus: 'ready',
    evidenceClass: 'cryptographic',
    officialSource: 'https://opensource.contentauthenticity.org/docs/node-landing/',
    lastVerified: '2026-08-18'
  },
  {
    id: 'anthropic.claude.text-watermark',
    name: 'Claude text watermark',
    method: 'keyed text watermark',
    generationStatus: 'active_for_supported_models',
    detectionStatus: 'official_api_pending',
    adapterStatus: 'ready',
    evidenceClass: 'keyed_watermark',
    officialSource: 'https://www.anthropic.com/news/claude-text-watermark',
    lastVerified: '2026-08-18'
  },
  {
    id: 'synthid.local.known-key',
    name: 'Local SynthID Text',
    method: 'known-key research profile',
    generationStatus: 'available_with_optional_service',
    detectionStatus: 'available_for_matching_local_profile',
    adapterStatus: 'ready',
    evidenceClass: 'keyed_watermark',
    officialSource: 'https://github.com/google-deepmind/synthid-text',
    lastVerified: '2026-08-18'
  },
  {
    id: 'metadata',
    name: 'Metadata and container signals',
    method: 'supporting evidence',
    generationStatus: 'not_applicable',
    detectionStatus: 'available',
    adapterStatus: 'ready',
    evidenceClass: 'metadata',
    officialSource: null,
    lastVerified: '2026-08-18'
  },
  {
    id: 'unicode',
    name: 'Invisible Unicode signals',
    method: 'supporting evidence',
    generationStatus: 'not_applicable',
    detectionStatus: 'available',
    adapterStatus: 'ready',
    evidenceClass: 'metadata',
    officialSource: null,
    lastVerified: '2026-08-18'
  }
]);

export function createEvidence(overrides) {
  return {
    id: crypto.randomUUID(),
    method: 'metadata',
    evidenceClass: 'metadata',
    status: 'not_detected',
    title: 'No signal',
    explanation: 'No supported signal was found.',
    limitations: [],
    ...overrides
  };
}

export function validateReport(report) {
  const errors = [];
  if (!report || typeof report !== 'object') errors.push('Report must be an object.');
  if (report?.schema !== REPORT_SCHEMA) errors.push(`schema must be ${REPORT_SCHEMA}`);
  if (!report?.id || typeof report.id !== 'string') errors.push('id is required.');
  if (!report?.createdAt || Number.isNaN(Date.parse(report.createdAt))) errors.push('createdAt must be ISO-8601.');
  if (!report?.input?.sha256 || !/^[a-f0-9]{64}$/i.test(report.input.sha256)) errors.push('input.sha256 must be SHA-256 hex.');
  if (!Array.isArray(report?.evidence)) errors.push('evidence must be an array.');
  for (const [index, item] of (report?.evidence || []).entries()) {
    if (!item.id) errors.push(`evidence[${index}].id is required.`);
    if (!item.method) errors.push(`evidence[${index}].method is required.`);
    if (!item.status) errors.push(`evidence[${index}].status is required.`);
    if (!Array.isArray(item.limitations)) errors.push(`evidence[${index}].limitations must be an array.`);
  }
  return { valid: errors.length === 0, errors };
}
