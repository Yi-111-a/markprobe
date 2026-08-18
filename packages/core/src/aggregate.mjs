const CLASS_ORDER = { cryptographic: 0, keyed_watermark: 1, metadata: 2, heuristic: 3 };

export function aggregateEvidence(evidence) {
  const sorted = [...evidence].sort((a,b) => (CLASS_ORDER[a.evidenceClass] ?? 9) - (CLASS_ORDER[b.evidenceClass] ?? 9));
  const cryptoInvalid = sorted.some(item => item.evidenceClass === 'cryptographic' && item.status === 'invalid');
  const cryptoValid = sorted.filter(item => item.evidenceClass === 'cryptographic' && item.status === 'valid');
  const c2paAi = cryptoValid.some(item => item.method === 'c2pa' && item.raw?.aiAssertion === true);
  const watermark = sorted.find(item => item.evidenceClass === 'keyed_watermark' && item.status === 'detected');
  const signal = sorted.find(item => ['metadata','heuristic'].includes(item.evidenceClass) && item.status === 'detected');

  let origin = 'unknown';
  let headline = 'INCONCLUSIVE';
  let explanation = 'No supported machine-verifiable attribution signal produced a positive result.';

  if (cryptoInvalid) {
    headline = 'PROVENANCE INVALID';
    explanation = 'A cryptographic provenance record was found, but integrity, signature, or asset-binding validation failed.';
  } else if (c2paAi) {
    origin = 'verified_ai_involvement';
    headline = 'VERIFIED AI INVOLVEMENT';
    explanation = 'A valid C2PA provenance record contains a recognized AI-related source or action assertion.';
  } else if (watermark) {
    origin = 'provider_likely_involved';
    headline = 'WATERMARK DETECTED';
    explanation = `${watermark.provider || 'A configured provider'} likely participated in generating or processing the content.`;
  } else if (cryptoValid.length) {
    origin = 'verified_provenance';
    headline = 'VERIFIED PROVENANCE';
    explanation = 'A valid cryptographic provenance record was found, without a recognized AI assertion.';
  } else if (signal) {
    origin = 'signal_found';
    headline = 'SIGNAL FOUND';
    explanation = 'Supporting metadata, Unicode, or heuristic evidence was found. It is not sufficient for provider attribution.';
  }

  const integrity = cryptoInvalid ? 'invalid' : cryptoValid.length ? 'valid' : 'unknown';
  return { sorted, summary: { origin, integrity, headline, explanation } };
}
