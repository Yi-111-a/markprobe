export type EvidenceClass =
  | "cryptographic"
  | "keyed_watermark"
  | "metadata"
  | "heuristic";

export type EvidenceStatus =
  | "detected"
  | "not_detected"
  | "valid"
  | "invalid"
  | "insufficient"
  | "unavailable"
  | "unsupported"
  | "error";

export type OriginAssessment =
  | "verified_ai_involvement"
  | "verified_provenance"
  | "provider_likely_involved"
  | "signal_found"
  | "unknown";

export type IntegrityAssessment = "valid" | "invalid" | "unknown";

export interface EvidenceItem {
  id: string;
  method:
    | "c2pa"
    | "synthid_text"
    | "provider_watermark"
    | "metadata"
    | "unicode"
    | "heuristic";
  provider?: string;
  evidenceClass: EvidenceClass;
  status: EvidenceStatus;
  score?: number;
  threshold?: number;
  scoreMeaning?: string;
  title: string;
  explanation: string;
  limitations: string[];
  detectorVersion?: string;
  keyId?: string;
  sourceReference?: string;
  raw?: Record<string, unknown>;
}

export interface ScanInput {
  kind: "text" | "file" | "url";
  name?: string;
  mime?: string;
  bytes?: number;
  sha256: string;
  textCharacters?: number;
  tokenEstimates?: Record<string, number>;
}

export interface ScanReport {
  schema: "markprobe.report.v1";
  id: string;
  createdAt: string;
  input: ScanInput;
  summary: {
    origin: OriginAssessment;
    integrity: IntegrityAssessment;
    headline: string;
    explanation: string;
  };
  evidence: EvidenceItem[];
  reproducibility: {
    command: string;
    markprobeVersion: string;
    registryVersion: string;
  };
}

export interface ScanOptions {
  allowRemoteManifests?: boolean;
  offline?: boolean;
  strictProviders?: boolean;
  providers?: string[];
  maxBytes?: number;
  sourceName?: string;
  reproducibleCommand?: string;
}

export interface ProviderCapability {
  id: string;
  name: string;
  method: string;
  generationStatus: "active" | "known_key_only" | "unknown" | "not_applicable";
  detectionStatus: "available" | "pending" | "optional" | "unsupported";
  configured: boolean;
  evidenceClass: EvidenceClass;
  lastVerified: string;
  source: string;
  note: string;
}
