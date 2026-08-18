import { spawnSync } from "node:child_process";
import { commandExists, compactObject, safeJsonParse, truncate } from "./utils.js";
export function analyzeMetadata(buffer, mime, name) {
    const data = Buffer.from(buffer);
    let metadata = {};
    if (mime === "image/png")
        metadata = parsePng(data);
    else if (mime === "image/jpeg")
        metadata = parseJpeg(data);
    else if (mime === "image/gif")
        metadata = parseGif(data);
    else if (mime === "application/pdf")
        metadata = parsePdf(data);
    else if (mime === "image/svg+xml")
        metadata = parseSvg(data);
    const ffprobe = maybeFfprobe(data, mime, name);
    if (ffprobe)
        metadata.ffprobe = ffprobe;
    const generatorSignals = findGeneratorSignals(data, metadata);
    if (generatorSignals.length > 0)
        metadata.generatorSignals = generatorSignals;
    const flattened = flattenMetadata(metadata);
    const meaningfulKeys = Object.keys(flattened).filter(isProvenanceRelevantMetadataKey);
    const hasSignals = meaningfulKeys.length > 0;
    return {
        metadata,
        evidence: {
            id: "metadata.file",
            method: "metadata",
            evidenceClass: "metadata",
            status: hasSignals ? "detected" : "not_detected",
            title: hasSignals ? "File and container metadata found" : "No supported metadata found",
            explanation: hasSignals
                ? `MarkProbe extracted ${meaningfulKeys.length} metadata field${meaningfulKeys.length === 1 ? "" : "s"}. Metadata can support an investigation but is editable and is not cryptographic proof.`
                : "No supported EXIF, PNG text, PDF information, SVG generator, or FFprobe metadata was extracted.",
            limitations: [
                "Metadata can be removed, changed, copied, or forged.",
                "Software names and generator strings are weak indicators, not model attribution.",
                "GPS values are intentionally not exposed by the default report."
            ],
            raw: {
                filename: name,
                fields: metadata,
                flattened
            }
        }
    };
}
function parsePng(buffer) {
    if (buffer.length < 24)
        return {};
    const out = {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20)
    };
    const text = {};
    let offset = 8;
    while (offset + 12 <= buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
        const start = offset + 8;
        const end = start + length;
        if (end + 4 > buffer.length)
            break;
        const chunk = buffer.subarray(start, end);
        if (type === "tEXt") {
            const split = chunk.indexOf(0);
            if (split > 0)
                text[chunk.subarray(0, split).toString("latin1")] = truncate(chunk.subarray(split + 1).toString("latin1"), 1000);
        }
        else if (type === "iTXt") {
            const keywordEnd = chunk.indexOf(0);
            if (keywordEnd > 0) {
                const keyword = chunk.subarray(0, keywordEnd).toString("utf8");
                let cursor = keywordEnd + 1;
                const compressed = chunk[cursor] === 1;
                cursor += 2;
                const languageEnd = chunk.indexOf(0, cursor);
                if (languageEnd >= 0)
                    cursor = languageEnd + 1;
                const translatedEnd = chunk.indexOf(0, cursor);
                if (translatedEnd >= 0)
                    cursor = translatedEnd + 1;
                if (!compressed)
                    text[keyword] = truncate(chunk.subarray(cursor).toString("utf8"), 1000);
                else
                    text[keyword] = "[compressed iTXt payload]";
            }
        }
        else if (type === "eXIf") {
            Object.assign(out, { exif: parseTiffExif(chunk) });
        }
        else if (type === "acTL" && chunk.length >= 8) {
            out.animationFrames = chunk.readUInt32BE(0);
            out.animationPlays = chunk.readUInt32BE(4);
        }
        offset = end + 4;
        if (type === "IEND")
            break;
    }
    if (Object.keys(text).length > 0)
        out.text = text;
    return compactObject(out);
}
function parseGif(buffer) {
    if (buffer.length < 10)
        return {};
    return {
        version: buffer.subarray(0, 6).toString("ascii"),
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8)
    };
}
function parseJpeg(buffer) {
    const out = {};
    let offset = 2;
    while (offset + 4 <= buffer.length) {
        if (buffer[offset] !== 0xff) {
            offset += 1;
            continue;
        }
        const marker = buffer[offset + 1];
        offset += 2;
        if (marker === 0xd9 || marker === 0xda)
            break;
        if (marker >= 0xd0 && marker <= 0xd7)
            continue;
        if (offset + 2 > buffer.length)
            break;
        const length = buffer.readUInt16BE(offset);
        if (length < 2 || offset + length > buffer.length)
            break;
        const segment = buffer.subarray(offset + 2, offset + length);
        if (marker === 0xe1 && segment.subarray(0, 6).toString("binary") === "Exif\0\0") {
            out.exif = parseTiffExif(segment.subarray(6));
        }
        else if (marker === 0xed) {
            const text = segment.toString("latin1");
            if (text.includes("Photoshop 3.0"))
                out.photoshopResource = true;
        }
        else if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && segment.length >= 6) {
            out.bitsPerChannel = segment[0];
            out.height = segment.readUInt16BE(1);
            out.width = segment.readUInt16BE(3);
            out.components = segment[5];
        }
        else if (marker === 0xfe) {
            out.comment = truncate(segment.toString("latin1"), 1000);
        }
        offset += length;
    }
    return compactObject(out);
}
function parseTiffExif(buffer) {
    if (buffer.length < 8)
        return {};
    const endian = buffer.subarray(0, 2).toString("ascii");
    const little = endian === "II";
    if (!little && endian !== "MM")
        return {};
    const read16 = (offset) => little ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset);
    const read32 = (offset) => little ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset);
    const tiffMagic = read16(2);
    if (tiffMagic !== 42)
        return {};
    const tags = {
        0x010e: "ImageDescription",
        0x010f: "Make",
        0x0110: "Model",
        0x0112: "Orientation",
        0x0131: "Software",
        0x0132: "DateTime",
        0x013b: "Artist",
        0x8298: "Copyright",
        0x8769: "ExifIFD",
        0x8825: "GPSIFD"
    };
    const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const output = {};
    const visited = new Set();
    const parseIfd = (ifdOffset, depth) => {
        if (depth > 2 || visited.has(ifdOffset) || ifdOffset < 0 || ifdOffset + 2 > buffer.length)
            return;
        visited.add(ifdOffset);
        const count = read16(ifdOffset);
        for (let i = 0; i < Math.min(count, 256); i += 1) {
            const entry = ifdOffset + 2 + i * 12;
            if (entry + 12 > buffer.length)
                break;
            const tag = read16(entry);
            const type = read16(entry + 2);
            const itemCount = read32(entry + 4);
            const bytes = (typeSize[type] ?? 1) * itemCount;
            const valueOffset = bytes <= 4 ? entry + 8 : read32(entry + 8);
            if (valueOffset < 0 || valueOffset + bytes > buffer.length)
                continue;
            const key = tags[tag];
            if (tag === 0x8769) {
                parseIfd(read32(entry + 8), depth + 1);
                continue;
            }
            if (tag === 0x8825) {
                output.GPSPresent = true;
                continue;
            }
            if (!key)
                continue;
            try {
                if (type === 2) {
                    output[key] = truncate(buffer.subarray(valueOffset, valueOffset + Math.max(0, bytes - 1)).toString("utf8").replace(/\0+$/g, ""), 500);
                }
                else if (type === 3 && itemCount === 1) {
                    output[key] = little ? buffer.readUInt16LE(valueOffset) : buffer.readUInt16BE(valueOffset);
                }
                else if (type === 4 && itemCount === 1) {
                    output[key] = little ? buffer.readUInt32LE(valueOffset) : buffer.readUInt32BE(valueOffset);
                }
            }
            catch {
                // Ignore malformed EXIF values while preserving the rest of the file scan.
            }
        }
    };
    try {
        parseIfd(read32(4), 0);
    }
    catch {
        return {};
    }
    return compactObject(output);
}
function parsePdf(buffer) {
    const text = buffer.subarray(0, Math.min(buffer.length, 4 * 1024 * 1024)).toString("latin1");
    const fields = {};
    for (const key of ["Title", "Author", "Subject", "Creator", "Producer", "CreationDate", "ModDate", "Keywords"]) {
        const regex = new RegExp(`/${key}\\s*(?:\\(([^)]{0,2000})\\)|<([0-9A-Fa-f]{2,4000})>)`);
        const match = text.match(regex);
        if (!match)
            continue;
        fields[key] = truncate(decodePdfValue(match[1] ?? match[2] ?? ""), 1000);
    }
    const pageMatches = text.match(/\/Type\s*\/Page\b/g);
    return compactObject({
        version: text.slice(0, 16).match(/%PDF-([\d.]+)/)?.[1],
        estimatedPages: pageMatches?.length,
        info: Object.keys(fields).length > 0 ? fields : undefined,
        linearized: /\/Linearized\s+\d/.test(text),
        encrypted: /\/Encrypt\b/.test(text)
    });
}
function decodePdfValue(value) {
    if (/^[0-9A-Fa-f]+$/.test(value) && value.length % 2 === 0) {
        try {
            const bytes = Buffer.from(value, "hex");
            if (bytes.subarray(0, 2).equals(Buffer.from([0xfe, 0xff]))) {
                const swapped = Buffer.alloc(Math.max(0, bytes.length - 2));
                for (let i = 2; i + 1 < bytes.length; i += 2) {
                    swapped[i - 2] = bytes[i + 1];
                    swapped[i - 1] = bytes[i];
                }
                return swapped.toString("utf16le");
            }
            return bytes.toString("utf8");
        }
        catch {
            return value;
        }
    }
    return value
        .replaceAll("\\n", "\n")
        .replaceAll("\\r", "\r")
        .replaceAll("\\(", "(")
        .replaceAll("\\)", ")")
        .replaceAll("\\\\", "\\");
}
function parseSvg(buffer) {
    const text = buffer.subarray(0, Math.min(buffer.length, 2 * 1024 * 1024)).toString("utf8");
    const root = text.match(/<svg\b([^>]*)>/i)?.[1] ?? "";
    const attr = (name) => root.match(new RegExp(`${name}=["']([^"']+)["']`, "i"))?.[1];
    const generator = text.match(/(?:generator|created with|exported by)[:=\s]+([^<\n]{1,120})/i)?.[1];
    return compactObject({
        width: attr("width"),
        height: attr("height"),
        viewBox: attr("viewBox"),
        generator: generator?.trim(),
        scriptsPresent: /<script\b/i.test(text),
        externalReferencesPresent: /(?:href|xlink:href)=["']https?:/i.test(text)
    });
}
function maybeFfprobe(buffer, mime, name) {
    if (!commandExists("ffprobe"))
        return null;
    if (!/^(audio|video)\//.test(mime) && !["image/gif", "image/webp", "image/avif", "image/heic"].includes(mime))
        return null;
    const result = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=format_name,duration,size,bit_rate:format_tags:stream=index,codec_name,codec_type,width,height,sample_rate,channels:stream_tags", "-of", "json", "pipe:0"], {
        input: buffer,
        maxBuffer: 8 * 1024 * 1024,
        timeout: 15_000,
        encoding: "utf8"
    });
    if (result.status !== 0 || !result.stdout)
        return null;
    const parsed = safeJsonParse(result.stdout);
    return parsed ? compactObject({ source: "ffprobe", name, ...parsed }) : null;
}
function findGeneratorSignals(buffer, metadata) {
    const sample = `${buffer.subarray(0, Math.min(buffer.length, 2 * 1024 * 1024)).toString("latin1")}\n${JSON.stringify(metadata)}`.toLowerCase();
    const patterns = [
        ["Adobe Photoshop", /adobe photoshop/],
        ["Adobe Firefly", /adobe firefly/],
        ["ComfyUI", /comfyui/],
        ["Stable Diffusion", /stable[ _-]?diffusion/],
        ["AUTOMATIC1111", /automatic1111|a1111/],
        ["Midjourney", /midjourney/],
        ["DALL-E", /dall[·-]?e/],
        ["OpenAI", /openai/],
        ["Gemini", /gemini/],
        ["Claude", /claude/],
        ["C2PA", /c2pa/],
        ["Content Credentials", /content credentials/]
    ];
    return patterns.flatMap(([label, regex]) => {
        const match = sample.match(regex)?.[0];
        return match ? [{ label, matched: match }] : [];
    });
}
function flattenMetadata(input, prefix = "", output = {}) {
    if (Array.isArray(input)) {
        input.slice(0, 100).forEach((item, index) => flattenMetadata(item, `${prefix}[${index}]`, output));
        return output;
    }
    if (input && typeof input === "object") {
        for (const [key, value] of Object.entries(input)) {
            flattenMetadata(value, prefix ? `${prefix}.${key}` : key, output);
        }
        return output;
    }
    if (input !== undefined && input !== null && input !== "")
        output[prefix] = input;
    return output;
}
function isProvenanceRelevantMetadataKey(key) {
    const structural = [
        /(^|\.)width$/i,
        /(^|\.)height$/i,
        /(^|\.)version$/i,
        /(^|\.)estimatedPages$/i,
        /(^|\.)linearized$/i,
        /(^|\.)encrypted$/i,
        /(^|\.)bitsPerChannel$/i,
        /(^|\.)components$/i,
        /(^|\.)animationFrames$/i,
        /(^|\.)animationPlays$/i,
        /(^|\.)viewBox$/i,
        /(^|\.)scriptsPresent$/i,
        /(^|\.)externalReferencesPresent$/i,
        /(^|\.)ffprobe\.(source|name)$/i,
        /(^|\.)ffprobe\.(format|streams)(\.|\[|$)/i
    ];
    if (structural.some((pattern) => pattern.test(key)))
        return false;
    return !key.endsWith(".raw");
}
