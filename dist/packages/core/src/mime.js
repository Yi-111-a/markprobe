import { extname } from "node:path";
const extensionMap = {
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".html": "text/html",
    ".htm": "text/html",
    ".json": "application/json",
    ".xml": "application/xml",
    ".js": "application/javascript",
    ".mjs": "application/javascript",
    ".ts": "text/plain",
    ".tsx": "text/plain",
    ".css": "text/css",
    ".csv": "text/csv",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".m4a": "audio/mp4",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".webm": "video/webm",
    ".avi": "video/x-msvideo",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
    ".heic": "image/heic",
    ".heif": "image/heif",
    ".avif": "image/avif",
    ".dng": "image/dng"
};
export function detectMime(buffer, name = "input.bin") {
    const b = Buffer.from(buffer);
    const ext = extname(name).toLowerCase();
    const byExt = extensionMap[ext];
    if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
        return { mime: "image/png", extension: ".png", confidence: "signature" };
    }
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
        return { mime: "image/jpeg", extension: ".jpg", confidence: "signature" };
    }
    if (b.length >= 6 && ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("ascii"))) {
        return { mime: "image/gif", extension: ".gif", confidence: "signature" };
    }
    if (b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP") {
        return { mime: "image/webp", extension: ".webp", confidence: "signature" };
    }
    if (b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WAVE") {
        return { mime: "audio/wav", extension: ".wav", confidence: "signature" };
    }
    if (b.length >= 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "AVI ") {
        return { mime: "video/x-msvideo", extension: ".avi", confidence: "signature" };
    }
    if (b.length >= 5 && b.subarray(0, 5).toString("ascii") === "%PDF-") {
        return { mime: "application/pdf", extension: ".pdf", confidence: "signature" };
    }
    if (b.length >= 4 && b.subarray(0, 4).toString("ascii") === "OggS") {
        return { mime: "application/ogg", extension: ".ogg", confidence: "signature" };
    }
    if (b.length >= 4 && b.subarray(0, 4).toString("ascii") === "\x1aE\xdf\xa3") {
        return { mime: byExt ?? "video/webm", extension: ext || ".webm", confidence: "signature" };
    }
    if (b.length >= 3 && (b.subarray(0, 3).toString("ascii") === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0))) {
        return { mime: "audio/mpeg", extension: ".mp3", confidence: "signature" };
    }
    if (b.length >= 12 && b.subarray(4, 8).toString("ascii") === "ftyp") {
        const brand = b.subarray(8, 12).toString("ascii").toLowerCase();
        if (brand.includes("avif") || brand.includes("avis"))
            return { mime: "image/avif", extension: ".avif", confidence: "signature" };
        if (brand.includes("heic") || brand.includes("heix") || brand.includes("mif1"))
            return { mime: "image/heic", extension: ".heic", confidence: "signature" };
        return { mime: byExt ?? "video/mp4", extension: ext || ".mp4", confidence: "signature" };
    }
    if (looksLikeText(b)) {
        return { mime: byExt ?? "text/plain", extension: ext || ".txt", confidence: byExt ? "extension" : "fallback" };
    }
    if (byExt)
        return { mime: byExt, extension: ext, confidence: "extension" };
    return { mime: "application/octet-stream", extension: ext || ".bin", confidence: "fallback" };
}
function looksLikeText(buffer) {
    const sample = buffer.subarray(0, Math.min(buffer.length, 8192));
    if (sample.includes(0))
        return false;
    let printable = 0;
    for (const byte of sample) {
        if (byte === 9 || byte === 10 || byte === 13 || (byte >= 32 && byte <= 126) || byte >= 0xc2)
            printable += 1;
    }
    return sample.length === 0 || printable / sample.length > 0.92;
}
