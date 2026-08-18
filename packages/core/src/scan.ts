import { readFile, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type { EvidenceItem, ScanOptions, ScanReport } from "../../contracts/src/index.ts";
import { aggregateEvidence } from "./aggregate.ts";
import { analyzeC2pa } from "./c2pa.ts";
import { DEFAULT_MAX_BYTES, MARKPROBE_VERSION, REGISTRY_VERSION, REPORT_SCHEMA, TEXT_MIME_TYPES } from "./constants.ts";
import { analyzeMetadata } from "./metadata.ts";
import { detectMime } from "./mime.ts";
import { safeFetchUrl } from "./network.ts";
import { detectClaudeWatermark, detectSynthId } from "./providers.ts";
import { analyzeUnicode } from "./unicode.ts";
import { byteSize, estimateTokens, scanId, sha256 } from "./utils.ts";

export async function scanText(text: string, options: ScanOptions = {}): Promise<ScanReport> {
  if (typeof text !== "string") throw new TypeError("Text input must be a string");
  const evidence: EvidenceItem[] = [];
  evidence.push(analyzeUnicode(text).evidence);

  const selected = new Set(options.providers ?? ["anthropic.claude", "synthid.local"]);
  if (!options.offline && selected.has("anthropic.claude")) evidence.push(await detectClaudeWatermark(text));
  else if (selected.has("anthropic.claude")) evidence.push(offlineProviderEvidence("provider.anthropic.claude", "Anthropic", "provider_watermark"));
  if (!options.offline && selected.has("synthid.local")) evidence.push(await detectSynthId(text));
  else if (selected.has("synthid.local")) evidence.push(offlineProviderEvidence("provider.synthid.local", "Local SynthID Text", "synthid_text"));

  return buildReport({
    kind: "text",
    name: options.sourceName ?? "pasted-text.txt",
    mime: "text/plain",
    bytes: byteSize(text),
    sha256: sha256(text),
    textCharacters: text.length,
    tokenEstimates: estimateTokens(text)
  }, evidence, options.reproducibleCommand ?? "markprobe scan --stdin");
}

export async function scanFile(path: string, options: ScanOptions = {}): Promise<ScanReport> {
  const absolute = resolve(path);
  const info = await stat(absolute);
  if (!info.isFile()) throw new Error(`Input is not a regular file: ${path}`);
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (info.size > maxBytes) throw new Error(`File size ${info.size} exceeds the ${maxBytes}-byte limit`);
  const buffer = await readFile(absolute);
  return scanBuffer(buffer, basename(path), { ...options, sourceName: basename(path) }, absolute);
}

export async function scanBuffer(
  buffer: Uint8Array,
  name: string,
  options: ScanOptions = {},
  localPath?: string
): Promise<ScanReport> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (buffer.byteLength > maxBytes) throw new Error(`Input size ${buffer.byteLength} exceeds the ${maxBytes}-byte limit`);
  const detected = detectMime(buffer, name);
  const evidence: EvidenceItem[] = [];

  const metadata = analyzeMetadata(buffer, detected.mime, name);
  evidence.push(metadata.evidence);

  const c2pa = await analyzeC2pa({
    buffer,
    path: localPath,
    mime: detected.mime,
    allowRemoteManifests: Boolean(options.allowRemoteManifests && !options.offline)
  });
  evidence.push(c2pa.evidence);

  let textCharacters: number | undefined;
  let tokenEstimates: Record<string, number> | undefined;
  if (TEXT_MIME_TYPES.has(detected.mime) || detected.mime.startsWith("text/")) {
    const text = Buffer.from(buffer).toString("utf8");
    textCharacters = text.length;
    tokenEstimates = estimateTokens(text);
    evidence.push(analyzeUnicode(text).evidence);
    const selected = new Set(options.providers ?? ["anthropic.claude", "synthid.local"]);
    if (!options.offline && selected.has("anthropic.claude")) evidence.push(await detectClaudeWatermark(text));
    else if (selected.has("anthropic.claude")) evidence.push(offlineProviderEvidence("provider.anthropic.claude", "Anthropic", "provider_watermark"));
    if (!options.offline && selected.has("synthid.local")) evidence.push(await detectSynthId(text));
    else if (selected.has("synthid.local")) evidence.push(offlineProviderEvidence("provider.synthid.local", "Local SynthID Text", "synthid_text"));
  }

  const report = buildReport({
    kind: "file",
    name,
    mime: detected.mime,
    bytes: buffer.byteLength,
    sha256: sha256(buffer),
    textCharacters,
    tokenEstimates
  }, evidence, options.reproducibleCommand ?? `markprobe scan ${shellQuote(name)}`);
  (report.input as any).mimeConfidence = detected.confidence;
  return report;
}

export async function scanUrl(url: string, options: ScanOptions = {}): Promise<ScanReport> {
  if (options.offline) throw new Error("URL scanning is disabled in offline mode");
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const fetched = await safeFetchUrl(url, { maxBytes, maxRedirects: 3 });
  const report = await scanBuffer(fetched.buffer, fetched.filename, {
    ...options,
    sourceName: fetched.filename,
    reproducibleCommand: options.reproducibleCommand ?? `markprobe scan ${shellQuote(url)}`
  });
  report.input.kind = "url";
  (report.input as any).sourceUrl = url;
  (report.input as any).finalUrl = fetched.finalUrl;
  if (fetched.contentType) (report.input as any).serverContentType = fetched.contentType;
  return report;
}

function buildReport(input: ScanReport["input"], evidence: EvidenceItem[], command: string): ScanReport {
  return {
    schema: REPORT_SCHEMA,
    id: scanId(),
    createdAt: new Date().toISOString(),
    input,
    summary: aggregateEvidence(evidence),
    evidence,
    reproducibility: {
      command,
      markprobeVersion: MARKPROBE_VERSION,
      registryVersion: REGISTRY_VERSION
    }
  };
}

function offlineProviderEvidence(id: string, provider: string, method: "provider_watermark" | "synthid_text"): EvidenceItem {
  return {
    id,
    method,
    provider,
    evidenceClass: "keyed_watermark",
    status: "unavailable",
    title: `${provider} detector skipped in offline mode`,
    explanation: "The scan was configured for offline execution, so no provider or local HTTP detector was contacted.",
    limitations: ["No positive or negative conclusion was drawn."]
  };
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_./:@=-]+$/.test(value)) return value;
  return `'${value.replaceAll("'", `'\\''`)}'`;
}
