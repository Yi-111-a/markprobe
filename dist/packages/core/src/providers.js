import { truncate } from "./utils.js";
const verifiedDate = "2026-08-18";
export function providerCapabilities() {
    return [
        {
            id: "c2pa",
            name: "C2PA Content Credentials",
            method: "Cryptographically signed provenance",
            generationStatus: "not_applicable",
            detectionStatus: "optional",
            configured: false,
            evidenceClass: "cryptographic",
            lastVerified: verifiedDate,
            source: "https://opensource.contentauthenticity.org/docs/sdk-repos/c2pa-js/packages/c2pa-node/",
            note: "Available when @contentauth/c2pa-node is installed. The portable build falls back to byte-level marker discovery without claiming validation."
        },
        {
            id: "synthid.local",
            name: "Local SynthID Text",
            method: "Known-key statistical text watermark",
            generationStatus: "known_key_only",
            detectionStatus: "optional",
            configured: Boolean(process.env.MARKPROBE_SYNTHID_URL),
            evidenceClass: "keyed_watermark",
            lastVerified: verifiedDate,
            source: "https://github.com/google-deepmind/synthid-text",
            note: "Only detects texts produced with the configured model, tokenizer, watermark parameters, and keys. It cannot detect arbitrary Gemini or Claude output."
        },
        {
            id: "anthropic.claude",
            name: "Claude text watermark",
            method: "Anthropic keyed statistical watermark",
            generationStatus: "active",
            detectionStatus: "pending",
            configured: Boolean(process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL),
            evidenceClass: "keyed_watermark",
            lastVerified: verifiedDate,
            source: "https://www.anthropic.com/news/claude-text-watermark",
            note: "Anthropic has announced a future detection API. MarkProbe does not substitute a heuristic detector while that official interface is unavailable."
        },
        {
            id: "metadata",
            name: "Metadata and container signals",
            method: "EXIF, PNG, PDF, SVG, FFprobe and generator strings",
            generationStatus: "not_applicable",
            detectionStatus: "available",
            configured: true,
            evidenceClass: "metadata",
            lastVerified: verifiedDate,
            source: "https://github.com/markprobe/markprobe",
            note: "Supporting evidence only. Metadata is editable and does not prove model attribution."
        },
        {
            id: "unicode",
            name: "Invisible Unicode inspector",
            method: "Zero-width, bidi, variation-selector and tag signals",
            generationStatus: "not_applicable",
            detectionStatus: "available",
            configured: true,
            evidenceClass: "metadata",
            lastVerified: verifiedDate,
            source: "https://www.unicode.org/versions/latest/",
            note: "Claude's announced watermark is not a hidden-character watermark."
        }
    ];
}
export async function detectClaudeWatermark(text) {
    const url = process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL?.trim();
    const token = process.env.MARKPROBE_ANTHROPIC_DETECTOR_TOKEN?.trim();
    const detectorVersion = process.env.MARKPROBE_ANTHROPIC_DETECTOR_VERSION?.trim();
    if (!url) {
        return {
            id: "provider.anthropic.claude",
            method: "provider_watermark",
            provider: "Anthropic",
            evidenceClass: "keyed_watermark",
            status: "unavailable",
            title: "Claude official verifier is not publicly configured",
            explanation: "Anthropic has announced a future watermark detection API. MarkProbe's adapter is ready, but it will not fabricate a result or substitute a style classifier.",
            limitations: [
                "No positive or negative conclusion about Claude involvement was drawn.",
                "Short, factual, code-heavy, lightly edited, or extensively rewritten text can be difficult to assess even with an official detector.",
                "A future official result would indicate likely Claude involvement, not necessarily complete authorship."
            ],
            sourceReference: "https://www.anthropic.com/news/claude-text-watermark",
            raw: { adapter: "ready", detector: "official_api_pending" }
        };
    }
    try {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                ...(token ? { authorization: `Bearer ${token}` } : {}),
                ...(detectorVersion ? { "x-detector-version": detectorVersion } : {})
            },
            body: JSON.stringify({ text }),
            signal: AbortSignal.timeout(30_000)
        });
        const raw = await response.json().catch(() => ({}));
        if (!response.ok)
            throw new Error(`HTTP ${response.status}: ${JSON.stringify(raw).slice(0, 500)}`);
        const status = normalizeProviderStatus(raw.status ?? raw.result ?? raw.verdict);
        return {
            id: "provider.anthropic.claude",
            method: "provider_watermark",
            provider: "Anthropic",
            evidenceClass: "keyed_watermark",
            status,
            score: numberOrUndefined(raw.score ?? raw.confidence ?? raw.probability),
            threshold: numberOrUndefined(raw.threshold),
            scoreMeaning: typeof raw.score_meaning === "string" ? raw.score_meaning : undefined,
            title: status === "detected"
                ? "Claude watermark detected by configured official verifier"
                : status === "not_detected"
                    ? "Configured Claude verifier did not detect its watermark"
                    : status === "insufficient"
                        ? "Text is insufficient for the configured Claude verifier"
                        : "Claude verifier returned an inconclusive result",
            explanation: typeof raw.explanation === "string"
                ? raw.explanation
                : "The configured provider endpoint returned a normalized MarkProbe result.",
            limitations: [
                "A negative result is not proof of human authorship.",
                "Editing, truncation, translation, and short text can reduce detectability.",
                "Provider scores are not comparable with scores from other detectors."
            ],
            detectorVersion: typeof raw.detector_version === "string" ? raw.detector_version : detectorVersion,
            keyId: typeof raw.key_id === "string" ? raw.key_id : undefined,
            sourceReference: "https://www.anthropic.com/news/claude-text-watermark",
            raw
        };
    }
    catch (error) {
        return {
            id: "provider.anthropic.claude",
            method: "provider_watermark",
            provider: "Anthropic",
            evidenceClass: "keyed_watermark",
            status: "error",
            title: "Claude verifier request failed",
            explanation: truncate(error instanceof Error ? error.message : String(error), 500),
            limitations: ["No authorship conclusion was drawn because the configured verifier did not complete."],
            detectorVersion,
            sourceReference: "https://www.anthropic.com/news/claude-text-watermark"
        };
    }
}
export async function detectSynthId(text, profile = "gpt2-dev-v1") {
    const base = process.env.MARKPROBE_SYNTHID_URL?.replace(/\/$/, "");
    if (!base) {
        return {
            id: "provider.synthid.local",
            method: "synthid_text",
            provider: "Local SynthID Text",
            evidenceClass: "keyed_watermark",
            status: "unavailable",
            title: "Local SynthID service is not configured",
            explanation: "Start the optional Python service and set MARKPROBE_SYNTHID_URL. This adapter only works with profiles and keys known to that service.",
            limitations: [
                "This is not a universal Gemini detector.",
                "The detector requires the exact model/tokenizer and watermark configuration used for generation.",
                "The Google DeepMind reference repository is intended for research reproducibility, not direct production deployment."
            ],
            sourceReference: "https://github.com/google-deepmind/synthid-text",
            raw: { profile }
        };
    }
    try {
        const response = await fetch(`${base}/v1/detect`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text, profile }),
            signal: AbortSignal.timeout(60_000)
        });
        const raw = await response.json().catch(() => ({}));
        if (!response.ok)
            throw new Error(`HTTP ${response.status}: ${JSON.stringify(raw).slice(0, 500)}`);
        const status = normalizeProviderStatus(raw.status);
        return {
            id: "provider.synthid.local",
            method: "synthid_text",
            provider: "Local SynthID Text",
            evidenceClass: "keyed_watermark",
            status,
            score: numberOrUndefined(raw.score),
            threshold: numberOrUndefined(raw.threshold),
            scoreMeaning: "Profile-specific score; do not compare across providers or profiles.",
            title: status === "detected"
                ? "Known-key SynthID Text signal detected"
                : status === "not_detected"
                    ? "Known-key SynthID Text signal not detected"
                    : status === "insufficient"
                        ? "Insufficient text for this SynthID profile"
                        : "SynthID profile returned an inconclusive result",
            explanation: typeof raw.explanation === "string"
                ? raw.explanation
                : `The configured local service evaluated the text with profile ${profile}.`,
            limitations: [
                "This result only applies to the configured local profile and keys.",
                "It does not establish that Gemini, Claude, or another provider produced the text.",
                "A negative result is not proof of human authorship."
            ],
            detectorVersion: typeof raw.detector_version === "string" ? raw.detector_version : undefined,
            keyId: typeof raw.key_id === "string" ? raw.key_id : undefined,
            sourceReference: "https://github.com/google-deepmind/synthid-text",
            raw
        };
    }
    catch (error) {
        return {
            id: "provider.synthid.local",
            method: "synthid_text",
            provider: "Local SynthID Text",
            evidenceClass: "keyed_watermark",
            status: "error",
            title: "Local SynthID request failed",
            explanation: truncate(error instanceof Error ? error.message : String(error), 500),
            limitations: ["No watermark conclusion was drawn because the detector did not complete."],
            sourceReference: "https://github.com/google-deepmind/synthid-text",
            raw: { profile }
        };
    }
}
function normalizeProviderStatus(value) {
    const normalized = String(value ?? "").toLowerCase().replaceAll("-", "_");
    if (["detected", "positive", "watermarked", "present"].includes(normalized))
        return "detected";
    if (["not_detected", "negative", "absent", "not_watermarked"].includes(normalized))
        return "not_detected";
    if (["insufficient", "too_short", "insufficient_text"].includes(normalized))
        return "insufficient";
    if (["unavailable", "not_configured", "pending"].includes(normalized))
        return "unavailable";
    if (["unsupported"].includes(normalized))
        return "unsupported";
    if (["error", "failed"].includes(normalized))
        return "error";
    return "unsupported";
}
function numberOrUndefined(value) {
    const numeric = typeof value === "number" ? value : Number(value);
    return Number.isFinite(numeric) ? numeric : undefined;
}
