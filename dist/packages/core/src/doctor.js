import { commandExists } from "./utils.js";
import { providerCapabilities } from "./providers.js";
export async function runDoctor() {
    const nodeMajor = Number(process.versions.node.split(".")[0]);
    const checks = [
        {
            id: "node",
            label: "Node.js",
            status: nodeMajor >= 22 ? "ok" : "error",
            detail: `${process.versions.node}; Node.js 22 or newer is required`
        },
        binaryCheck("ffprobe", "FFprobe", false),
        binaryCheck("ffmpeg", "FFmpeg", false),
        binaryCheck("exiftool", "ExifTool", false)
    ];
    try {
        const sdk = await import("@contentauth/c2pa-node");
        checks.push({
            id: "c2pa",
            label: "C2PA Node SDK",
            status: sdk.Reader ? "ok" : "warn",
            detail: sdk.Reader ? "@contentauth/c2pa-node Reader available" : "Package loaded but Reader was not found"
        });
    }
    catch {
        checks.push({
            id: "c2pa",
            label: "C2PA Node SDK",
            status: "warn",
            detail: "Optional package not installed; only weak C2PA container-marker inspection is available"
        });
    }
    const synthidUrl = process.env.MARKPROBE_SYNTHID_URL;
    if (synthidUrl) {
        try {
            const response = await fetch(`${synthidUrl.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(3000) });
            checks.push({ id: "synthid", label: "SynthID service", status: response.ok ? "ok" : "warn", detail: `${synthidUrl} returned HTTP ${response.status}` });
        }
        catch (error) {
            checks.push({ id: "synthid", label: "SynthID service", status: "warn", detail: `${synthidUrl}: ${error instanceof Error ? error.message : String(error)}` });
        }
    }
    else {
        checks.push({ id: "synthid", label: "SynthID service", status: "warn", detail: "MARKPROBE_SYNTHID_URL is not configured" });
    }
    checks.push({
        id: "anthropic",
        label: "Claude detector adapter",
        status: process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL ? "ok" : "warn",
        detail: process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL
            ? "A detector endpoint is configured"
            : "Adapter ready; official public detector endpoint is not configured"
    });
    checks.push({
        id: "providers",
        label: "Provider registry",
        status: "ok",
        detail: `${providerCapabilities().length} provider/method records loaded`
    });
    return checks;
}
function binaryCheck(command, label, required) {
    const present = commandExists(command);
    return {
        id: command,
        label,
        status: present ? "ok" : required ? "error" : "warn",
        detail: present ? `${command} is available on PATH` : `${command} is not installed; related metadata features will be skipped`
    };
}
