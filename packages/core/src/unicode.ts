import type { EvidenceItem } from "../../contracts/src/index.ts";

interface SignalDefinition {
  id: string;
  name: string;
  test: (codePoint: number) => boolean;
}

const definitions: SignalDefinition[] = [
  {
    id: "zero_width",
    name: "Zero-width characters",
    test: (cp) => [0x200b, 0x200c, 0x200d, 0x2060, 0xfeff].includes(cp)
  },
  {
    id: "bidi_control",
    name: "Bidirectional control characters",
    test: (cp) => (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069)
  },
  {
    id: "variation_selector",
    name: "Variation selectors",
    test: (cp) => (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)
  },
  {
    id: "tag_character",
    name: "Unicode tag characters",
    test: (cp) => cp >= 0xe0000 && cp <= 0xe007f
  },
  {
    id: "word_joiner_soft_hyphen",
    name: "Soft hyphen or invisible separators",
    test: (cp) => [0x00ad, 0x034f, 0x061c, 0x180e].includes(cp)
  }
];

export interface UnicodeSignal {
  id: string;
  name: string;
  count: number;
  positions: Array<{ index: number; codePoint: string }>;
}

export function analyzeUnicode(text: string): { evidence: EvidenceItem; signals: UnicodeSignal[] } {
  const buckets = new Map<string, UnicodeSignal>();
  let utf16Index = 0;
  for (const char of text) {
    const cp = char.codePointAt(0)!;
    for (const definition of definitions) {
      if (!definition.test(cp)) continue;
      const bucket = buckets.get(definition.id) ?? {
        id: definition.id,
        name: definition.name,
        count: 0,
        positions: []
      };
      bucket.count += 1;
      if (bucket.positions.length < 50) {
        bucket.positions.push({ index: utf16Index, codePoint: `U+${cp.toString(16).toUpperCase().padStart(4, "0")}` });
      }
      buckets.set(definition.id, bucket);
    }
    utf16Index += char.length;
  }

  const signals = [...buckets.values()];
  const total = signals.reduce((sum, signal) => sum + signal.count, 0);
  return {
    signals,
    evidence: {
      id: "unicode.hidden-signals",
      method: "unicode",
      evidenceClass: "metadata",
      status: total > 0 ? "detected" : "not_detected",
      title: total > 0 ? "Invisible Unicode signals found" : "No targeted invisible Unicode signals found",
      explanation:
        total > 0
          ? `${total} targeted invisible or control character${total === 1 ? "" : "s"} were found. These characters can carry formatting, obfuscation, or application-specific data, but are not proof of an AI watermark.`
          : "The scan did not find zero-width, bidirectional-control, variation-selector, tag, or related characters targeted by this adapter.",
      limitations: [
        "Claude's announced text watermark is statistical and is not implemented as hidden Unicode characters.",
        "Invisible characters can be legitimate and do not prove AI authorship.",
        "This adapter does not detect statistical token-selection watermarks."
      ],
      raw: { total, signals }
    }
  };
}
