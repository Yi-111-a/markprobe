import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { formatReport, providerCapabilities, runDoctor, scanBuffer, scanText, scanUrl } from "../../packages/core/src/index.js";
const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "public");
const host = process.env.MARKPROBE_HOST ?? "127.0.0.1";
const port = Number(process.env.MARKPROBE_PORT ?? "3210");
const maxBytes = Number(process.env.MARKPROBE_MAX_UPLOAD_BYTES ?? String(100 * 1024 * 1024));
const server = createServer(async (request, response) => {
    try {
        setSecurityHeaders(response);
        const url = new URL(request.url ?? "/", `http://${request.headers.host ?? `${host}:${port}`}`);
        if (url.pathname === "/api/health" && request.method === "GET")
            return json(response, 200, { status: "ok", version: "1.0.0" });
        if (url.pathname === "/api/providers" && request.method === "GET")
            return json(response, 200, { providers: providerCapabilities() });
        if (url.pathname === "/api/doctor" && request.method === "GET")
            return json(response, 200, { checks: await runDoctor() });
        if (url.pathname === "/api/scan/text" && request.method === "POST") {
            const body = await readJsonBody(request, Math.min(maxBytes, 2 * 1024 * 1024));
            if (typeof body.text !== "string")
                return json(response, 400, { error: "text must be a string" });
            const report = await scanText(body.text, {
                offline: Boolean(body.offline),
                sourceName: typeof body.name === "string" ? body.name : "pasted-text.txt",
                providers: Array.isArray(body.providers) ? body.providers.map(String) : undefined,
                maxBytes
            });
            return json(response, 200, report);
        }
        if (url.pathname === "/api/scan/file" && request.method === "POST") {
            const body = await readJsonBody(request, Math.ceil(maxBytes * 1.4) + 1024 * 1024);
            if (typeof body.name !== "string" || typeof body.dataBase64 !== "string")
                return json(response, 400, { error: "name and dataBase64 are required" });
            const buffer = Buffer.from(body.dataBase64, "base64");
            if (buffer.byteLength > maxBytes)
                return json(response, 413, { error: `file exceeds ${maxBytes} bytes` });
            const report = await scanBuffer(buffer, sanitizeFilename(body.name), {
                offline: Boolean(body.offline),
                allowRemoteManifests: Boolean(body.allowRemoteManifests),
                providers: Array.isArray(body.providers) ? body.providers.map(String) : undefined,
                maxBytes
            });
            return json(response, 200, report);
        }
        if (url.pathname === "/api/scan/url" && request.method === "POST") {
            const body = await readJsonBody(request, 32 * 1024);
            if (typeof body.url !== "string")
                return json(response, 400, { error: "url must be a string" });
            const report = await scanUrl(body.url, {
                offline: false,
                allowRemoteManifests: Boolean(body.allowRemoteManifests),
                providers: Array.isArray(body.providers) ? body.providers.map(String) : undefined,
                maxBytes
            });
            return json(response, 200, report);
        }
        if (url.pathname === "/api/report" && request.method === "POST") {
            const body = await readJsonBody(request, 10 * 1024 * 1024);
            const format = String(body.format ?? "json");
            if (!["json", "markdown", "html", "sarif"].includes(format))
                return json(response, 400, { error: "unsupported format" });
            const rendered = formatReport(body.report, format);
            response.statusCode = 200;
            response.setHeader("content-type", format === "html" ? "text/html; charset=utf-8" : "text/plain; charset=utf-8");
            return response.end(rendered);
        }
        if (request.method === "GET")
            return serveStatic(url.pathname, response);
        return json(response, 404, { error: "not found" });
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return json(response, /exceed|too large/i.test(message) ? 413 : 500, { error: message });
    }
});
server.listen(port, host, () => {
    console.log(`\n  MarkProbe portable preview`);
    console.log(`  http://${host}:${port}\n`);
    console.log(`  CLI: node --experimental-strip-types packages/cli/src/index.ts doctor\n`);
});
async function serveStatic(pathname, response) {
    const requested = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const safe = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, "");
    const path = join(publicDir, safe);
    if (!path.startsWith(publicDir))
        return json(response, 403, { error: "forbidden" });
    try {
        const content = await readFile(path);
        response.statusCode = 200;
        response.setHeader("content-type", mimeFor(extname(path)));
        response.setHeader("cache-control", extname(path) === ".html" ? "no-store" : "public, max-age=3600");
        response.end(content);
    }
    catch {
        if (!extname(pathname)) {
            const content = await readFile(join(publicDir, "index.html"));
            response.statusCode = 200;
            response.setHeader("content-type", "text/html; charset=utf-8");
            response.end(content);
            return;
        }
        json(response, 404, { error: "not found" });
    }
}
function json(response, status, value) {
    response.statusCode = status;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify(value));
}
async function readJsonBody(request, limit) {
    const chunks = [];
    let total = 0;
    for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.byteLength;
        if (total > limit)
            throw new Error(`request body exceeds ${limit} bytes`);
        chunks.push(buffer);
    }
    const body = Buffer.concat(chunks).toString("utf8");
    if (!body)
        return {};
    try {
        return JSON.parse(body);
    }
    catch {
        throw new Error("request body is not valid JSON");
    }
}
function setSecurityHeaders(response) {
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("x-frame-options", "DENY");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader("cross-origin-opener-policy", "same-origin");
    response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}
function mimeFor(extension) {
    return {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".gif": "image/gif",
        ".json": "application/json; charset=utf-8",
        ".ico": "image/x-icon"
    }[extension] ?? "application/octet-stream";
}
function sanitizeFilename(value) {
    return value.replaceAll("\\", "/").split("/").at(-1)?.replace(/[\u0000-\u001f]/g, "") || "upload.bin";
}
