#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { MARKPROBE_VERSION, formatReport, providerCapabilities, runDoctor, scanFile, scanText, scanUrl } from "../../core/src/index.js";
const ansi = {
    reset: "\u001b[0m",
    bold: "\u001b[1m",
    dim: "\u001b[2m",
    green: "\u001b[38;2;124;255;178m",
    blue: "\u001b[38;2;110;168;254m",
    yellow: "\u001b[38;2;255;202;102m",
    red: "\u001b[38;2;255;107;107m",
    gray: "\u001b[38;2;146;160;179m"
};
main().catch((error) => {
    console.error(`${ansi.red}${ansi.bold}ERROR${ansi.reset} ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
});
async function main() {
    const args = process.argv.slice(2);
    const command = args.shift() ?? "help";
    if (["help", "--help", "-h"].includes(command))
        return printHelp();
    if (["version", "--version", "-v"].includes(command)) {
        console.log(MARKPROBE_VERSION);
        return;
    }
    if (command === "providers")
        return printProviders();
    if (command === "doctor")
        return doctor();
    if (command === "scan")
        return scanCommand(args);
    if (command === "c2pa")
        return c2paCommand(args);
    if (command === "report")
        return reportCommand(args);
    throw new Error(`Unknown command: ${command}. Run 'markprobe help'.`);
}
async function scanCommand(args) {
    const parsed = parseArgs(args);
    const format = selectFormat(parsed.flags);
    const output = optionValue(parsed.flags, "out");
    const providers = optionValue(parsed.flags, "provider")?.split(",").map((value) => value.trim()).filter(Boolean);
    const maxBytesText = optionValue(parsed.flags, "max-bytes");
    const options = {
        offline: hasFlag(parsed.flags, "offline"),
        allowRemoteManifests: hasFlag(parsed.flags, "allow-remote-manifests"),
        strictProviders: hasFlag(parsed.flags, "strict-providers"),
        providers,
        maxBytes: maxBytesText ? parsePositiveInteger(maxBytesText, "--max-bytes") : undefined
    };
    let report;
    const inlineText = optionValue(parsed.flags, "text");
    if (inlineText !== undefined) {
        report = await scanText(inlineText, { ...options, reproducibleCommand: `markprobe scan --text ${shellQuote(inlineText)}` });
    }
    else if (hasFlag(parsed.flags, "stdin")) {
        const text = await readStdin();
        report = await scanText(text, { ...options, reproducibleCommand: "markprobe scan --stdin" });
    }
    else {
        const target = parsed.positionals[0];
        if (!target)
            throw new Error("scan requires a file path, URL, --text, or --stdin");
        report = /^https?:\/\//i.test(target)
            ? await scanUrl(target, { ...options, reproducibleCommand: `markprobe scan ${shellQuote(target)}` })
            : await scanFile(target, { ...options, reproducibleCommand: `markprobe scan ${shellQuote(target)}` });
    }
    enforceStrictProviders(report, options.strictProviders);
    const rendered = formatReport(report, format);
    if (output) {
        await writeFile(resolve(output), rendered, "utf8");
        console.log(`${ansi.green}✓${ansi.reset} Wrote ${format.toUpperCase()} report to ${output}`);
    }
    else if (format !== "json" || hasFlag(parsed.flags, "json") || hasFlag(parsed.flags, "pretty")) {
        process.stdout.write(rendered);
    }
    else {
        printTerminalReport(report);
    }
    const failOn = optionValue(parsed.flags, "fail-on");
    if (failOn && policyTriggered(report, failOn))
        process.exitCode = 1;
}
async function c2paCommand(args) {
    const action = args.shift() ?? "inspect";
    if (!["inspect", "verify"].includes(action))
        throw new Error("c2pa supports 'inspect' and 'verify'");
    const target = args.shift();
    if (!target)
        throw new Error(`c2pa ${action} requires a file path`);
    const report = await scanFile(target, {
        offline: true,
        providers: [],
        allowRemoteManifests: args.includes("--allow-remote-manifests")
    });
    const c2pa = report.evidence.find((item) => item.method === "c2pa");
    if (!c2pa)
        throw new Error("C2PA adapter did not return evidence");
    console.log(JSON.stringify(c2pa, null, 2));
    if (action === "verify" && c2pa.status === "invalid")
        process.exitCode = 1;
}
async function reportCommand(args) {
    const source = args.shift();
    if (!source)
        throw new Error("report requires a MarkProbe JSON report path");
    const parsed = parseArgs(args);
    const format = (optionValue(parsed.flags, "format") ?? "markdown");
    if (!["json", "markdown", "html", "sarif"].includes(format))
        throw new Error(`Unsupported report format: ${format}`);
    const report = JSON.parse(await readFile(resolve(source), "utf8"));
    const rendered = formatReport(report, format);
    const out = optionValue(parsed.flags, "out");
    if (out)
        await writeFile(resolve(out), rendered, "utf8");
    else
        process.stdout.write(rendered);
}
function printTerminalReport(report) {
    const color = report.summary.integrity === "invalid"
        ? ansi.red
        : report.summary.origin === "unknown"
            ? ansi.yellow
            : ansi.green;
    console.log(`${ansi.dim}MarkProbe ${MARKPROBE_VERSION}${ansi.reset}\n`);
    console.log(`${ansi.gray}INPUT${ansi.reset}`);
    console.log("─".repeat(64));
    line("Name", report.input.name ?? report.input.kind);
    line("Type", report.input.mime ?? "text/plain");
    line("Size", report.input.bytes !== undefined ? formatBytes(report.input.bytes) : "—");
    line("SHA-256", report.input.sha256);
    console.log(`\n${ansi.gray}ORIGIN${ansi.reset}`);
    console.log("─".repeat(64));
    console.log(`${color}${ansi.bold}${report.summary.headline}${ansi.reset}`);
    console.log(`${ansi.dim}${report.summary.explanation}${ansi.reset}`);
    console.log(`\n${ansi.gray}INTEGRITY${ansi.reset}`);
    console.log("─".repeat(64));
    console.log(report.summary.integrity.toUpperCase());
    console.log(`\n${ansi.gray}EVIDENCE${ansi.reset}`);
    console.log("─".repeat(64));
    for (const item of report.evidence) {
        const statusColor = ["valid", "detected"].includes(item.status)
            ? ansi.green
            : ["invalid", "error"].includes(item.status)
                ? ansi.red
                : ["unavailable", "insufficient", "unsupported"].includes(item.status)
                    ? ansi.yellow
                    : ansi.gray;
        const title = item.title.length > 42 ? `${item.title.slice(0, 41)}…` : item.title;
        console.log(`${title.padEnd(44)} ${statusColor}${item.status.toUpperCase()}${ansi.reset}`);
    }
    console.log(`\n${ansi.yellow}Important:${ansi.reset} No supported signal found is not proof of human authorship.`);
    console.log(`${ansi.dim}Reproduce: ${report.reproducibility.command}${ansi.reset}`);
}
function line(label, value) {
    console.log(`${label.padEnd(12)} ${value}`);
}
function printProviders() {
    const providers = providerCapabilities();
    console.log(`${ansi.bold}MarkProbe provider registry${ansi.reset}\n`);
    for (const provider of providers) {
        const state = provider.detectionStatus === "available" || provider.configured ? `${ansi.green}READY${ansi.reset}` : `${ansi.yellow}${provider.detectionStatus.toUpperCase()}${ansi.reset}`;
        console.log(`${ansi.bold}${provider.name}${ansi.reset}  ${state}`);
        console.log(`  ${provider.method}`);
        console.log(`  ${ansi.dim}${provider.note}${ansi.reset}\n`);
    }
}
async function doctor() {
    const checks = await runDoctor();
    console.log(`${ansi.bold}MarkProbe doctor${ansi.reset}\n`);
    for (const check of checks) {
        const marker = check.status === "ok" ? `${ansi.green}✓${ansi.reset}` : check.status === "error" ? `${ansi.red}✗${ansi.reset}` : `${ansi.yellow}!${ansi.reset}`;
        console.log(`${marker} ${check.label.padEnd(25)} ${check.detail}`);
    }
    if (checks.some((check) => check.status === "error"))
        process.exitCode = 2;
}
function enforceStrictProviders(report, strict = false) {
    if (!strict)
        return;
    const unavailable = report.evidence.filter((item) => item.evidenceClass === "keyed_watermark" && ["unavailable", "error", "unsupported"].includes(item.status));
    if (unavailable.length > 0) {
        console.error(`${ansi.red}Strict provider mode failed:${ansi.reset} ${unavailable.map((item) => item.provider ?? item.id).join(", ")}`);
        process.exitCode = 4;
    }
}
function policyTriggered(report, policy) {
    const policies = policy.split(",").map((item) => item.trim());
    return policies.some((item) => {
        if (item === "invalid-provenance")
            return report.summary.integrity === "invalid";
        if (item === "verified-ai")
            return report.summary.origin === "verified_ai_involvement";
        if (item === "watermark-detected")
            return report.evidence.some((evidence) => evidence.evidenceClass === "keyed_watermark" && evidence.status === "detected");
        if (item === "provider-unavailable")
            return report.evidence.some((evidence) => evidence.evidenceClass === "keyed_watermark" && evidence.status === "unavailable");
        if (item === "signal-found")
            return report.summary.origin === "signal_found";
        return false;
    });
}
function selectFormat(flags) {
    if (hasFlag(flags, "json") || hasFlag(flags, "pretty"))
        return "json";
    const value = optionValue(flags, "format") ?? "terminal";
    if (value === "terminal")
        return "json";
    if (!["json", "markdown", "html", "sarif"].includes(value))
        throw new Error(`Unsupported format: ${value}`);
    return value;
}
function parseArgs(args) {
    const positionals = [];
    const flags = new Map();
    const valueFlags = new Set(["text", "out", "format", "provider", "max-bytes", "fail-on"]);
    for (let i = 0; i < args.length; i += 1) {
        const arg = args[i];
        if (arg === "--") {
            positionals.push(...args.slice(i + 1));
            break;
        }
        if (!arg.startsWith("--")) {
            positionals.push(arg);
            continue;
        }
        const [rawName, inline] = arg.slice(2).split(/=(.*)/s);
        if (valueFlags.has(rawName)) {
            const value = inline !== undefined && inline !== "" ? inline : args[++i];
            if (value === undefined)
                throw new Error(`--${rawName} requires a value`);
            flags.set(rawName, value);
        }
        else {
            flags.set(rawName, inline !== undefined ? inline : true);
        }
    }
    return { positionals, flags };
}
function optionValue(flags, name) {
    const value = flags.get(name);
    return typeof value === "string" ? value : undefined;
}
function hasFlag(flags, name) {
    return flags.get(name) === true || flags.get(name) === "true";
}
async function readStdin() {
    const chunks = [];
    for await (const chunk of process.stdin)
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return Buffer.concat(chunks).toString("utf8");
}
function parsePositiveInteger(value, label) {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number <= 0)
        throw new Error(`${label} must be a positive integer`);
    return number;
}
function formatBytes(bytes) {
    if (bytes < 1024)
        return `${bytes} B`;
    if (bytes < 1024 ** 2)
        return `${(bytes / 1024).toFixed(1)} KiB`;
    if (bytes < 1024 ** 3)
        return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
    return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
}
function shellQuote(value) {
    if (/^[A-Za-z0-9_./:@=-]+$/.test(value))
        return value;
    return `'${value.replaceAll("'", `'\\''`)}'`;
}
function printHelp() {
    console.log(`${ansi.bold}MarkProbe ${MARKPROBE_VERSION}${ansi.reset}
The open-source AI watermark and content provenance inspector.

${ansi.bold}USAGE${ansi.reset}
  markprobe scan <path-or-url> [options]
  markprobe scan --text "content"
  markprobe scan --stdin
  markprobe c2pa inspect <file>
  markprobe c2pa verify <file>
  markprobe providers
  markprobe doctor
  markprobe report <report.json> --format markdown|html|sarif

${ansi.bold}SCAN OPTIONS${ansi.reset}
  --json                         Emit JSON
  --format json|markdown|html|sarif
  --out <path>                   Write report to a file
  --offline                      Disable all network detector calls
  --allow-remote-manifests       Permit C2PA remote-manifest resolution
  --provider <ids>               Comma-separated provider IDs
  --strict-providers             Exit 4 if requested providers are unavailable
  --max-bytes <number>           Input size limit
  --fail-on <policies>           invalid-provenance, verified-ai,
                                 watermark-detected, provider-unavailable,
                                 signal-found

${ansi.yellow}Important:${ansi.reset} A missing signal is not proof of human authorship.`);
}
