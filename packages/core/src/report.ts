import type { EvidenceItem, ScanReport } from "../../contracts/src/index.ts";
import { escapeHtml, stableStringify } from "./utils.ts";

export type ReportFormat = "json" | "markdown" | "html" | "sarif";

export function formatReport(report: ScanReport, format: ReportFormat): string {
  if (format === "json") return `${stableStringify(report)}\n`;
  if (format === "markdown") return markdownReport(report);
  if (format === "html") return htmlReport(report);
  return `${stableStringify(sarifReport(report))}\n`;
}

export function markdownReport(report: ScanReport): string {
  const rows = report.evidence.map((item) =>
    `| ${escapeMarkdown(item.title)} | ${item.evidenceClass} | ${item.status} | ${escapeMarkdown(item.provider ?? "—")} |`
  ).join("\n");
  const detail = report.evidence.map((item) => [
    `### ${escapeMarkdown(item.title)}`,
    "",
    `- **Method:** \`${item.method}\``,
    `- **Class:** \`${item.evidenceClass}\``,
    `- **Status:** \`${item.status}\``,
    item.score !== undefined ? `- **Score:** ${item.score}` : "",
    item.threshold !== undefined ? `- **Threshold:** ${item.threshold}` : "",
    "",
    item.explanation,
    "",
    "Limitations:",
    ...item.limitations.map((line) => `- ${line}`)
  ].filter(Boolean).join("\n")).join("\n\n");

  return `# MarkProbe report\n\n` +
    `**Verdict:** ${report.summary.headline}\n\n` +
    `${report.summary.explanation}\n\n` +
    `- Scan ID: \`${report.id}\`\n` +
    `- Created: ${report.createdAt}\n` +
    `- Input: ${report.input.name ?? report.input.kind}\n` +
    `- SHA-256: \`${report.input.sha256}\`\n` +
    `- Integrity: \`${report.summary.integrity}\`\n\n` +
    `## Evidence\n\n` +
    `| Finding | Class | Status | Provider |\n|---|---|---|---|\n${rows}\n\n` +
    `${detail}\n\n` +
    `> No supported signal found is not proof of human authorship.\n\n` +
    `Reproduce: \`${report.reproducibility.command}\`\n`;
}

export function htmlReport(report: ScanReport): string {
  const cards = report.evidence.map((item) => evidenceCard(item)).join("\n");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MarkProbe report ${escapeHtml(report.id)}</title>
<style>
:root{color-scheme:dark;--bg:#080a0f;--panel:#10141d;--line:#273041;--text:#e8edf3;--muted:#92a0b3;--green:#7cffb2;--blue:#6ea8fe;--yellow:#ffca66;--red:#ff6b6b}*{box-sizing:border-box}body{margin:0;background:radial-gradient(circle at 15% -10%,#17263d 0,transparent 34%),var(--bg);font-family:Inter,ui-sans-serif,system-ui;color:var(--text)}main{max-width:1040px;margin:auto;padding:54px 24px 80px}.brand{font:700 14px ui-monospace,monospace;letter-spacing:.2em}.hero{border:1px solid var(--line);background:rgba(16,20,29,.82);border-radius:20px;padding:34px;margin:28px 0}.eyebrow{color:var(--muted);font:12px ui-monospace,monospace;letter-spacing:.16em}.verdict{font-size:clamp(34px,6vw,70px);line-height:.98;margin:14px 0;color:var(--green)}.meta{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:24px}.meta div,.card{border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:18px}.label{font:11px ui-monospace,monospace;letter-spacing:.12em;color:var(--muted)}.value{margin-top:8px;word-break:break-word}.cards{display:grid;gap:14px}.status{float:right;font:700 11px ui-monospace,monospace;padding:5px 9px;border:1px solid var(--line);border-radius:999px}.detected,.valid{color:var(--green)}.invalid,.error{color:var(--red)}.unavailable,.unsupported,.insufficient{color:var(--yellow)}p,li{color:#bdc7d5;line-height:1.6}pre{overflow:auto;background:#080b11;padding:14px;border-radius:10px;border:1px solid #202838;font-size:12px}.note{margin-top:30px;color:var(--yellow)}</style></head>
<body><main><div class="brand">MARKPROBE / EVIDENCE REPORT</div><section class="hero"><div class="eyebrow">ORIGIN ASSESSMENT</div><h1 class="verdict">${escapeHtml(report.summary.headline)}</h1><p>${escapeHtml(report.summary.explanation)}</p><div class="meta"><div><span class="label">SCAN ID</span><div class="value">${escapeHtml(report.id)}</div></div><div><span class="label">INTEGRITY</span><div class="value">${escapeHtml(report.summary.integrity.toUpperCase())}</div></div><div><span class="label">SHA-256</span><div class="value">${escapeHtml(report.input.sha256)}</div></div></div></section><div class="cards">${cards}</div><p class="note">No supported signal found is not proof of human authorship.</p></main></body></html>`;
}

function evidenceCard(item: EvidenceItem): string {
  return `<article class="card"><span class="status ${escapeHtml(item.status)}">${escapeHtml(item.status.toUpperCase())}</span><div class="label">${escapeHtml(item.evidenceClass.toUpperCase())} / ${escapeHtml(item.method)}</div><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.explanation)}</p><details><summary>Limitations and raw evidence</summary><ul>${item.limitations.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul><pre>${escapeHtml(stableStringify(item.raw ?? {}))}</pre></details></article>`;
}

export function sarifReport(report: ScanReport): Record<string, unknown> {
  const results = report.evidence
    .filter((item) => ["invalid", "error", "detected"].includes(item.status))
    .map((item) => ({
      ruleId: `markprobe/${item.method}/${item.id}`,
      level: item.status === "invalid" || item.status === "error" ? "error" : "note",
      message: { text: `${item.title}: ${item.explanation}` },
      properties: {
        evidenceClass: item.evidenceClass,
        status: item.status,
        provider: item.provider
      }
    }));
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: "MarkProbe",
          version: report.reproducibility.markprobeVersion,
          informationUri: "https://github.com/markprobe/markprobe"
        }
      },
      results
    }]
  };
}

function escapeMarkdown(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}
