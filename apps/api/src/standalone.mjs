import { createServer } from 'node:http';
import { readFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanFile, scanText, providerStatus } from '../../../packages/core/src/index.mjs';
import { formatReport } from '../../../packages/report/src/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const projectRoot = normalize(join(here, '../../..'));
const publicRoot = join(projectRoot, 'apps/web/public-standalone');
const reports = new Map();

const CONTENT_TYPES = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.gif':'image/gif', '.json':'application/json; charset=utf-8', '.ico':'image/x-icon'
};

function headers(extra = {}) {
  return {
    'x-content-type-options':'nosniff',
    'x-frame-options':'DENY',
    'referrer-policy':'no-referrer',
    'permissions-policy':'camera=(), microphone=(), geolocation=()',
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    ...extra
  };
}

function sendJson(res, status, body) {
  const payload = Buffer.from(JSON.stringify(body, null, 2));
  res.writeHead(status, headers({'content-type':'application/json; charset=utf-8','content-length':payload.length}));
  res.end(payload);
}

async function readBody(req, limit = 140 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Request body too large.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function keep(report) {
  reports.set(report.id, report);
  while (reports.size > 100) reports.delete(reports.keys().next().value);
  return report;
}

async function routeApi(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/health') return sendJson(res, 200, { ok:true, service:'markprobe-standalone', version:'1.0.0' });
  if (req.method === 'GET' && url.pathname === '/api/providers') return sendJson(res, 200, { providers: providerStatus() });
  if (req.method === 'POST' && url.pathname === '/api/scan/text') {
    const body = JSON.parse((await readBody(req, 3 * 1024 * 1024)).toString('utf8') || '{}');
    if (typeof body.text !== 'string') return sendJson(res, 400, { error:'text must be a string' });
    return sendJson(res, 200, keep(await scanText(body.text, { name: body.name || 'pasted-text.txt' })));
  }
  if (req.method === 'POST' && url.pathname === '/api/scan/file') {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    if (typeof body.dataBase64 !== 'string') return sendJson(res, 400, { error:'dataBase64 is required' });
    const file = Buffer.from(body.dataBase64, 'base64');
    const max = Number(process.env.MARKPROBE_MAX_UPLOAD_BYTES || 100 * 1024 * 1024);
    if (file.length > max) return sendJson(res, 413, { error:`file exceeds ${max} bytes` });
    const dir = await mkdtemp(join(tmpdir(), 'markprobe-'));
    const safeName = String(body.name || 'upload.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = join(dir, safeName);
    try {
      await writeFile(path, file);
      const report = await scanFile(path, { name: body.name || safeName, mime: body.mime });
      return sendJson(res, 200, keep(report));
    } finally { await rm(dir, { recursive:true, force:true }); }
  }
  if (req.method === 'POST' && url.pathname === '/api/scan/demo') {
    const demoText = `MarkProbe demo: this paragraph contains a zero-width signal\u200Band a bidirectional control\u2066sample\u2069. These characters are supporting evidence only; they are not a Claude watermark.`;
    return sendJson(res, 200, keep(await scanText(demoText, { name:'unicode-demo.txt' })));
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/reports/')) {
    const id = url.pathname.split('/').pop();
    const report = reports.get(id);
    if (!report) return sendJson(res, 404, { error:'report not found' });
    const format = url.searchParams.get('format') || 'json';
    if (format === 'json') return sendJson(res, 200, report);
    const payload = Buffer.from(formatReport(report, format));
    const type = format === 'html' ? 'text/html; charset=utf-8' : format === 'sarif' ? 'application/sarif+json' : 'text/markdown; charset=utf-8';
    res.writeHead(200, headers({'content-type':type,'content-length':payload.length,'content-disposition':`attachment; filename="markprobe-${id}.${format === 'markdown' ? 'md' : format}"`}));
    return res.end(payload);
  }
  return sendJson(res, 404, { error:'API route not found' });
}

async function serveStatic(res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const safe = normalize(requested).replace(/^(\.\.(\/|\\|$))+/, '');
  const path = join(publicRoot, safe);
  if (!path.startsWith(publicRoot) || !existsSync(path)) {
    const fallback = join(publicRoot, 'index.html');
    const payload = await readFile(fallback);
    res.writeHead(200, headers({'content-type':'text/html; charset=utf-8','content-length':payload.length}));
    return res.end(payload);
  }
  const payload = await readFile(path);
  res.writeHead(200, headers({'content-type':CONTENT_TYPES[extname(path)] || 'application/octet-stream','content-length':payload.length,'cache-control':path.endsWith('index.html')?'no-cache':'public, max-age=3600'}));
  res.end(payload);
}

export function startStandaloneServer() {
  const port = Number(process.env.MARKPROBE_PORT || 4817);
  const host = process.env.MARKPROBE_HOST || '127.0.0.1';
  const server = createServer(async (req,res) => {
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || `${host}:${port}`}`);
      if (url.pathname.startsWith('/api/')) await routeApi(req,res,url);
      else await serveStatic(res,url.pathname);
    } catch (error) {
      const status = Number(error?.statusCode || 500);
      sendJson(res, status, { error: error instanceof Error ? error.message : String(error) });
    }
  });
  return new Promise(resolve => server.listen(port,host,() => {
    console.log(`MarkProbe is running at http://${host}:${port}`);
    console.log('Press Ctrl+C to stop.');
    resolve(server);
  }));
}

if (process.argv[1] && normalize(process.argv[1]) === normalize(fileURLToPath(import.meta.url))) startStandaloneServer();
