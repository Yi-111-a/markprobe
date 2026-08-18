import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
export async function safeFetchUrl(rawUrl, options) {
    let current = new URL(rawUrl);
    const maxRedirects = options.maxRedirects ?? 3;
    for (let redirect = 0; redirect <= maxRedirects; redirect += 1) {
        await validatePublicHttpUrl(current);
        const response = await fetch(current, {
            method: "GET",
            redirect: "manual",
            headers: { "user-agent": "MarkProbe/1.0 (+https://github.com/markprobe/markprobe)" },
            signal: AbortSignal.timeout(30_000)
        });
        if ([301, 302, 303, 307, 308].includes(response.status)) {
            const location = response.headers.get("location");
            if (!location)
                throw new Error(`Redirect ${response.status} did not include a Location header`);
            if (redirect === maxRedirects)
                throw new Error(`URL exceeded the ${maxRedirects}-redirect limit`);
            current = new URL(location, current);
            continue;
        }
        if (!response.ok)
            throw new Error(`Remote server returned HTTP ${response.status}`);
        const declared = Number(response.headers.get("content-length") ?? "0");
        if (declared > options.maxBytes)
            throw new Error(`Remote content length ${declared} exceeds the ${options.maxBytes}-byte limit`);
        if (!response.body)
            throw new Error("Remote response did not contain a body");
        const chunks = [];
        let total = 0;
        const reader = response.body.getReader();
        while (true) {
            const { done, value } = await reader.read();
            if (done)
                break;
            total += value.byteLength;
            if (total > options.maxBytes) {
                await reader.cancel("size limit exceeded");
                throw new Error(`Remote content exceeds the ${options.maxBytes}-byte limit`);
            }
            chunks.push(Buffer.from(value));
        }
        const filename = decodeURIComponent(current.pathname.split("/").filter(Boolean).at(-1) ?? "download.bin");
        return {
            buffer: Buffer.concat(chunks),
            contentType: response.headers.get("content-type")?.split(";")[0]?.trim(),
            finalUrl: current.toString(),
            filename
        };
    }
    throw new Error("Unreachable redirect state");
}
export async function validatePublicHttpUrl(url) {
    if (!["http:", "https:"].includes(url.protocol))
        throw new Error("Only http:// and https:// URLs are allowed");
    if (url.username || url.password)
        throw new Error("URLs containing credentials are not allowed");
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (["localhost", "localhost.localdomain"].includes(host) || host.endsWith(".localhost"))
        throw new Error("Localhost URLs are blocked");
    if (isBlockedAddress(host))
        throw new Error("Private, loopback, link-local, multicast, and reserved addresses are blocked");
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (addresses.length === 0)
        throw new Error("URL hostname did not resolve");
    for (const { address } of addresses) {
        if (isBlockedAddress(address))
            throw new Error(`URL resolved to blocked address ${address}`);
    }
}
export function isBlockedAddress(address) {
    const value = address.toLowerCase().replace(/^\[|\]$/g, "");
    if (!isIP(value))
        return false;
    if (value.includes(":")) {
        if (value === "::" || value === "::1")
            return true;
        if (value.startsWith("fc") || value.startsWith("fd"))
            return true;
        if (/^fe[89ab]/.test(value))
            return true;
        if (value.startsWith("ff"))
            return true;
        if (value.startsWith("2001:db8"))
            return true;
        if (value.startsWith("::ffff:"))
            return isBlockedAddress(value.slice(7));
        return false;
    }
    const parts = value.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
        return true;
    const [a, b] = parts;
    return (a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 0) ||
        (a === 192 && b === 168) ||
        (a === 192 && b === 0 && parts[2] === 2) ||
        (a === 198 && (b === 18 || b === 19)) ||
        (a === 198 && b === 51 && parts[2] === 100) ||
        (a === 203 && b === 0 && parts[2] === 113) ||
        a >= 224);
}
