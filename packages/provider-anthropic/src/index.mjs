import { createEvidence } from '../../contracts/src/index.mjs';

function normalizeStatus(value) {
  const text = String(value ?? '').toLowerCase().replace(/[ -]+/g, '_');
  if (['detected','watermark_detected','positive','likely'].includes(text)) return 'detected';
  if (['not_detected','watermark_not_detected','negative','unlikely'].includes(text)) return 'not_detected';
  if (['insufficient','insufficient_text','too_short'].includes(text)) return 'insufficient';
  if (['unsupported','not_supported'].includes(text)) return 'unsupported';
  if (['unavailable','pending'].includes(text)) return 'unavailable';
  if (['error','failed'].includes(text)) return 'error';
  return null;
}

export function anthropicCapabilities(env = process.env) {
  const configured = Boolean(env.MARKPROBE_ANTHROPIC_DETECTOR_URL && env.MARKPROBE_ANTHROPIC_DETECTOR_TOKEN);
  return {
    detection: configured ? 'available' : 'pending',
    configured,
    sourceUpdatedAt: '2026-08-18',
    officialSource: 'https://www.anthropic.com/news/claude-text-watermark'
  };
}

export async function detectClaudeWatermark(text, options = {}) {
  const env = options.env || process.env;
  const url = env.MARKPROBE_ANTHROPIC_DETECTOR_URL;
  const token = env.MARKPROBE_ANTHROPIC_DETECTOR_TOKEN;
  const version = env.MARKPROBE_ANTHROPIC_DETECTOR_VERSION || 'unpublished';

  if (!url || !token) {
    return createEvidence({
      id: 'anthropic.claude.text-watermark',
      method: 'provider_watermark',
      provider: 'Anthropic',
      evidenceClass: 'keyed_watermark',
      status: 'unavailable',
      title: 'Claude official watermark detector unavailable',
      explanation: 'Anthropic has announced a future watermark detection API, but no public interface is configured in this MarkProbe instance.',
      limitations: [
        'No negative authorship conclusion was drawn.',
        'A generic AI-text classifier is not a Claude watermark detector.',
        'Short, factual, code-heavy, or substantially rewritten text may contain less detectable signal.'
      ],
      sourceReference: 'https://www.anthropic.com/news/claude-text-watermark',
      raw: { configured: false, detectorStatus: 'official_api_pending' }
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 20000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'authorization': `Bearer ${token}`,
        'content-type': 'application/json',
        'accept': 'application/json',
        'x-markprobe-adapter-version': '1.0.0'
      },
      body: JSON.stringify({ text, detector_version: version }),
      signal: controller.signal
    });
    const bodyText = await response.text();
    let body;
    try { body = bodyText ? JSON.parse(bodyText) : {}; }
    catch { body = { message: bodyText.slice(0, 1000) }; }
    if (!response.ok) throw new Error(`Detector HTTP ${response.status}: ${body?.message || response.statusText}`);

    const status = normalizeStatus(body.status || body.result || body.verdict || body.watermark_status);
    if (!status) throw new Error('Detector response did not contain a recognized status.');
    const score = Number.isFinite(Number(body.score ?? body.likelihood ?? body.confidence))
      ? Number(body.score ?? body.likelihood ?? body.confidence) : undefined;
    const threshold = Number.isFinite(Number(body.threshold)) ? Number(body.threshold) : undefined;

    return createEvidence({
      id: 'anthropic.claude.text-watermark',
      method: 'provider_watermark',
      provider: 'Anthropic',
      evidenceClass: 'keyed_watermark',
      status,
      title: status === 'detected' ? 'Claude watermark detected by configured official verifier'
        : status === 'not_detected' ? 'Claude watermark not detected by configured verifier'
        : status === 'insufficient' ? 'Insufficient text for Claude watermark detection'
        : `Claude detector returned ${status}`,
      explanation: body.explanation || body.message || 'Result normalized from the configured Anthropic detector endpoint.',
      limitations: Array.isArray(body.limitations) ? body.limitations : [
        'A watermark result indicates likely Claude involvement, not ownership or sole authorship.',
        'A negative result does not prove human authorship.'
      ],
      score,
      threshold,
      detectorVersion: body.detector_version || version,
      keyId: body.key_id,
      sourceReference: 'https://www.anthropic.com/news/claude-text-watermark',
      raw: { configured: true, response: body }
    });
  } catch (error) {
    return createEvidence({
      id: 'anthropic.claude.text-watermark',
      method: 'provider_watermark',
      provider: 'Anthropic',
      evidenceClass: 'keyed_watermark',
      status: 'error',
      title: 'Claude watermark detector request failed',
      explanation: error instanceof Error ? error.message : String(error),
      limitations: ['No positive or negative attribution conclusion was drawn.'],
      sourceReference: 'https://www.anthropic.com/news/claude-text-watermark',
      raw: { configured: true }
    });
  } finally {
    clearTimeout(timer);
  }
}
