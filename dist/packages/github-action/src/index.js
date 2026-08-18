import { appendFile, readdir, stat, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { formatReport, scanFile } from "../../core/src/index.js";
const input = (name, fallback) => process.env[`INPUT_${name.replaceAll("-", "_").toUpperCase()}`] || fallback;
const target = resolve(input("path", "public"));
const recursive = input("recursive", "true").toLowerCase() === "true";
const offline = input("offline", "true").toLowerCase() === "true";
const reportPath = resolve(input("report", "markprobe.sarif"));
const policies = input("fail-on", "invalid-provenance").split(",").map((value) => value.trim()).filter(Boolean);
try {
    const files = await collectFiles(target, recursive);
    const reports = [];
    let failed = false;
    for (const file of files) {
        const report = await scanFile(file, { offline, reproducibleCommand: `markprobe scan ${JSON.stringify(file)}` });
        reports.push(report);
        failed ||= policies.some((policy) => triggers(report, policy));
        console.log(`${report.summary.headline.padEnd(24)} ${file}`);
    }
    const sarif = combineSarif(reports.map((report) => JSON.parse(formatReport(report, "sarif"))));
    await writeFile(reportPath, JSON.stringify(sarif, null, 2) + "\n");
    await output("report", reportPath);
    await output("scanned-files", String(files.length));
    if (failed) {
        console.error(`MarkProbe policy triggered: ${policies.join(", ")}`);
        process.exitCode = 1;
    }
}
catch (error) {
    console.error(error instanceof Error ? error.stack : String(error));
    process.exitCode = 2;
}
async function collectFiles(path, descend) {
    const info = await stat(path);
    if (info.isFile())
        return [path];
    if (!info.isDirectory())
        return [];
    const output = [];
    for (const entry of await readdir(path, { withFileTypes: true })) {
        const child = resolve(path, entry.name);
        if (entry.isFile())
            output.push(child);
        else if (entry.isDirectory() && descend)
            output.push(...await collectFiles(child, descend));
    }
    return output.sort();
}
function triggers(report, policy) {
    if (policy === "invalid-provenance")
        return report.summary.integrity === "invalid";
    if (policy === "verified-ai")
        return report.summary.origin === "verified_ai_involvement";
    if (policy === "watermark-detected")
        return report.evidence.some((item) => item.evidenceClass === "keyed_watermark" && item.status === "detected");
    if (policy === "provider-unavailable")
        return report.evidence.some((item) => item.evidenceClass === "keyed_watermark" && item.status === "unavailable");
    if (policy === "signal-found")
        return report.summary.origin === "signal_found";
    return false;
}
function combineSarif(documents) {
    const runs = documents.flatMap((document) => document.runs || []);
    return { version: "2.1.0", "$schema": "https://json.schemastore.org/sarif-2.1.0.json", runs };
}
async function output(name, value) {
    const path = process.env.GITHUB_OUTPUT;
    if (path)
        await appendFile(path, `${name}=${value}\n`);
}
