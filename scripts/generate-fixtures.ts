#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

const root = new URL("../fixtures/", import.meta.url);
const dirs = ["text/plain", "text/unicode", "media", "expected"];
for (const dir of dirs) await mkdir(new URL(`${dir}/`, root), { recursive: true });

await writeFile(new URL("text/plain/human-note-en.txt", root), "A concise human-authored fixture used to verify that absence of a supported signal remains inconclusive.\n");
await writeFile(new URL("text/plain/human-note-zh.txt", root), "这是一段用于测试的普通中文文本。未发现受支持信号，并不代表它一定由人类创作。\n");
await writeFile(new URL("text/unicode/zero-width.txt", root), "MarkProbe inspects e\u200Bvidence without treating hidden characters as an AI watermark.\n");
await writeFile(new URL("text/unicode/bidi-controls.txt", root), "Visible text \u2066isolated\u2069 with bidi controls.\n");
await writeFile(new URL("text/unicode/variation-selector.txt", root), "A\uFE0F variation-selector fixture.\n");

await writeFile(new URL("media/bare.png", root), png({}));
await writeFile(new URL("media/plain.png", root), png({ software: "MarkProbe Fixture Generator", comment: "Plain fixture" }));
await writeFile(new URL("media/ai-metadata.png", root), png({ software: "ComfyUI", comment: "Stable Diffusion test metadata" }));
await writeFile(new URL("media/c2pa-marker-unverified.png", root), Buffer.concat([
  png({ software: "MarkProbe Fixture Generator", comment: "Unverified byte marker fixture" }),
  Buffer.from("c2pa\0jumb\0trainedAlgorithmicMedia", "latin1")
]));
await writeFile(new URL("media/metadata.svg", root), `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><metadata>generator: Adobe Firefly fixture</metadata><rect width="640" height="360" fill="#101820"/><text x="36" y="190" fill="#e8edf3" font-size="36">MarkProbe Fixture</text></svg>`);
await writeFile(new URL("media/metadata.pdf", root), minimalPdf());
await writeFile(new URL("expected/unicode-zero-width.json", root), JSON.stringify({ status: "detected", method: "unicode", signal: "zero_width" }, null, 2));
await writeFile(new URL("expected/metadata-ai.json", root), JSON.stringify({ status: "detected", method: "metadata", generator: "ComfyUI" }, null, 2));
console.log("Generated MarkProbe fixtures.");

function png(text: Record<string, string>): Buffer {
  const signature = Buffer.from([137,80,78,71,13,10,26,10]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(640,0); ihdr.writeUInt32BE(360,4); ihdr[8]=8; ihdr[9]=2;
  const row = Buffer.alloc(1 + 640 * 3); row[0] = 0;
  for (let x=0;x<640;x++){ row[1+x*3]=8; row[2+x*3]=10; row[3+x*3]=15; }
  const raw = Buffer.concat(Array.from({length:360},()=>row));
  const chunks = [chunk("IHDR", ihdr)];
  for (const [key,value] of Object.entries(text)) chunks.push(chunk("tEXt", Buffer.from(`${capitalize(key)}\0${value}`, "latin1")));
  chunks.push(chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)));
  return Buffer.concat([signature, ...chunks]);
}
function chunk(type: string, data: Buffer): Buffer {
  const typeBuffer=Buffer.from(type,"ascii"); const out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length,0); typeBuffer.copy(out,4); data.copy(out,8);
  out.writeUInt32BE(crc32(Buffer.concat([typeBuffer,data]))>>>0,8+data.length); return out;
}
function crc32(buffer: Buffer): number {
  let crc=0xffffffff;
  for(const byte of buffer){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (crc^0xffffffff)>>>0;
}
function capitalize(value:string){return value.charAt(0).toUpperCase()+value.slice(1);}
function minimalPdf(): Buffer {
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >> endobj\n",
    "4 0 obj << /Length 0 >> stream\n\nendstream endobj\n",
    "5 0 obj << /Title (MarkProbe Fixture) /Creator (ComfyUI) /Producer (MarkProbe Test Generator) >> endobj\n"
  ];
  let body="%PDF-1.4\n"; const offsets=[0];
  for(const object of objects){offsets.push(Buffer.byteLength(body));body+=object;}
  const xref=Buffer.byteLength(body); body+=`xref\n0 6\n0000000000 65535 f \n`;
  for(let i=1;i<=5;i++)body+=`${String(offsets[i]).padStart(10,"0")} 00000 n \n`;
  body+=`trailer << /Size 6 /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body,"latin1");
}
