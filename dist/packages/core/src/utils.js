import { createHash, randomUUID } from "node:crypto";
import { access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { spawnSync } from "node:child_process";
export function sha256(data) {
    return createHash("sha256").update(data).digest("hex");
}
export function scanId() {
    return `scan_${randomUUID().replaceAll("-", "").slice(0, 20)}`;
}
export async function fileExists(path) {
    try {
        await access(path, fsConstants.R_OK);
        return true;
    }
    catch {
        return false;
    }
}
export function commandExists(command) {
    const checker = process.platform === "win32" ? "where" : "which";
    const result = spawnSync(checker, [command], { stdio: "ignore" });
    return result.status === 0;
}
export function safeJsonParse(value) {
    if (value === null || value === undefined)
        return null;
    if (typeof value === "object")
        return value;
    if (typeof value !== "string")
        return null;
    try {
        return JSON.parse(value);
    }
    catch {
        return null;
    }
}
export function compactObject(input) {
    const output = {};
    for (const [key, value] of Object.entries(input)) {
        if (value === undefined || value === null || value === "")
            continue;
        if (Array.isArray(value) && value.length === 0)
            continue;
        output[key] = value;
    }
    return output;
}
export function estimateTokens(text) {
    const latinWords = (text.match(/[A-Za-z0-9_]+/g) ?? []).length;
    const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length;
    const punctuation = (text.match(/[^\p{L}\p{N}\s]/gu) ?? []).length;
    const rough = Math.max(1, Math.round(latinWords * 1.3 + cjk * 1.05 + punctuation * 0.25));
    return { rough };
}
export function byteSize(value) {
    return Buffer.byteLength(value, "utf8");
}
export function stableStringify(value) {
    return JSON.stringify(sortObject(value), null, 2);
}
function sortObject(value) {
    if (Array.isArray(value))
        return value.map(sortObject);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => [key, sortObject(item)]));
    }
    return value;
}
export function redactPath(value) {
    const normalized = value.replaceAll("\\", "/");
    const parts = normalized.split("/");
    return parts.at(-1) || value;
}
export function escapeHtml(value) {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}
export function truncate(value, max = 240) {
    return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
