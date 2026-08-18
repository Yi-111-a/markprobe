import type {
  EvidenceItem,
  IntegrityAssessment,
  OriginAssessment,
  ScanReport
} from "../../contracts/src/index.ts";

export function aggregateEvidence(evidence: EvidenceItem[]): ScanReport["summary"] {
  const c2pa = evidence.find((item) => item.method === "c2pa");
  const watermarks = evidence.filter((item) => item.evidenceClass === "keyed_watermark");
  const metadata = evidence.filter((item) => item.evidenceClass === "metadata");

  let integrity: IntegrityAssessment = "unknown";
  if (c2pa?.status === "invalid") integrity = "invalid";
  else if (c2pa?.status === "valid") integrity = "valid";

  let origin: OriginAssessment = "unknown";
  const c2paAi = c2pa?.status === "valid" && Array.isArray((c2pa.raw as any)?.aiSignals) && (c2pa.raw as any).aiSignals.length > 0;
  if (c2paAi) origin = "verified_ai_involvement";
  else if (c2pa?.status === "valid") origin = "verified_provenance";
  else if (watermarks.some((item) => item.status === "detected")) origin = "provider_likely_involved";
  else if (metadata.some((item) => item.status === "detected") || c2pa?.status === "detected") origin = "signal_found";

  const copy: Record<OriginAssessment, { headline: string; explanation: string }> = {
    verified_ai_involvement: {
      headline: "VERIFIED AI INVOLVEMENT",
      explanation: "A validated cryptographic provenance record includes a supported algorithmic-media source or action signal."
    },
    verified_provenance: {
      headline: "VERIFIED PROVENANCE",
      explanation: "A C2PA provenance record was validated, but MarkProbe did not identify a supported assertion proving AI involvement."
    },
    provider_likely_involved: {
      headline: "WATERMARK DETECTED",
      explanation: "A configured keyed-watermark detector reported a positive result. The result applies only to that provider or local profile."
    },
    signal_found: {
      headline: "SIGNAL FOUND",
      explanation: "Supporting metadata, Unicode, or unverified container signals were found. They are not sufficient for provider attribution."
    },
    unknown: {
      headline: "INCONCLUSIVE",
      explanation: "No supported machine-verifiable positive signal was established. This is not proof of human authorship."
    }
  };

  if (integrity === "invalid") {
    return {
      origin,
      integrity,
      headline: "PROVENANCE INVALID",
      explanation: "A provenance record was present, but validation failed. Review the raw validation statuses before making a decision."
    };
  }

  return { origin, integrity, ...copy[origin] };
}
