import { createEvidence } from '../../contracts/src/index.mjs';

function normalizeStatus(value) {
  const text = String(value ?? '').toLowerCase().replace(/[ -]+/g, '_');
  if (['detected','positive','watermarked'].includes(text)) return 'detected';
  if (['not_detected','negative','not_watermarked'].includes(text)) return 'not_detected';
  if (['insufficient','too_short'].includes(text)) return 'insufficient';
  if (['unavailable','not_ready'].includes(text)) return 'unavailable';
  if (['unsupported'].includes(text)) return 'unsupported';
  return 'error';
}

export async function detectLocalSynthId(text, options = {}) {
  const baseUrl = options.baseUrl || process.env.MARKPROBE_SYNTHID_URL;
  const profile = options.profile || process.env.MARKPROBE_SYNTHID_PROFILE || 'gpt2-dev-v1';
  if (!baseUrl) {
    return createEvidence({
      id: 'synthid.local.known-key',
      method: 'synthid_text',
      provider: 'Local SynthID profile',
      evidenceClass: 'keyed_watermark',
      status: 'unavailable',
      title: 'Local SynthID service not configured',
      explanation: 'Set MARKPROBE_SYNTHID_URL and run the optional Python service to test a matching known-key profile.',
      limitations: [
        'A local profile cannot verify arbitrary Gemini or Claude output.',
        'Detection only applies when the generation configuration, tokenizer, model family, detector, and key match.'
      ],
      sourceReference: 'https://github.com/google-deepmind/synthid-text',
      raw: { configured: false, profile }
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 30000);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/v1/detect`, {
      method: 'POST',
      headers: {'content-type':'application/json','accept':'application/json'},
      body: JSON.stringify({ text, profile }),
      signal: controller.signal
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body?.detail || `SynthID service HTTP ${response.status}`);
    const status = normalizeStatus(body.status);
    return createEvidence({
      id: 'synthid.local.known-key',
      method: 'synthid_text',
      provider: 'Local SynthID profile',
      evidenceClass: 'keyed_watermark',
      status,
      title: status === 'detected' ? `Local SynthID profile ${profile} detected`
        : status === 'not_detected' ? `Local SynthID profile ${profile} not detected`
        : status === 'insufficient' ? `Insufficient text for local SynthID profile ${profile}`
        : `Local SynthID service returned ${status}`,
      explanation: body.explanation || 'Result returned by the configured known-key SynthID service.',
      limitations: body.limitations || [
        'This result applies only to the named local profile and key.',
        'It is not a Gemini or Claude provider verification result.'
      ],
      score: Number.isFinite(Number(body.score)) ? Number(body.score) : undefined,
      threshold: Number.isFinite(Number(body.threshold)) ? Number(body.threshold) : undefined,
      detectorVersion: body.detector_version,
      keyId: body.key_id,
      sourceReference: 'https://github.com/google-deepmind/synthid-text',
      raw: body
    });
  } catch (error) {
    return createEvidence({
      id: 'synthid.local.known-key',
      method: 'synthid_text',
      provider: 'Local SynthID profile',
      evidenceClass: 'keyed_watermark',
      status: 'error',
      title: 'Local SynthID service request failed',
      explanation: error instanceof Error ? error.message : String(error),
      limitations: ['No positive or negative attribution conclusion was drawn.'],
      sourceReference: 'https://github.com/google-deepmind/synthid-text',
      raw: { configured: true, profile }
    });
  } finally {
    clearTimeout(timer);
  }
}
