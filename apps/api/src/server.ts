import Fastify from "fastify";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import { z } from "zod";
import { formatReport, providerCapabilities, runDoctor, scanBuffer, scanText, scanUrl } from "@markprobe/core";

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    redact: ["req.headers.authorization", "body.text", "body.dataBase64"]
  },
  bodyLimit: Number(process.env.MARKPROBE_MAX_UPLOAD_BYTES ?? 104_857_600)
});

await app.register(cors, {
  origin: (origin, callback) => {
    if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) callback(null, true);
    else callback(new Error("Origin not allowed"), false);
  },
  methods: ["GET", "POST"]
});
await app.register(multipart, {
  limits: { files: 1, fileSize: Number(process.env.MARKPROBE_MAX_UPLOAD_BYTES ?? 104_857_600) }
});

app.addHook("onSend", async (_request, reply, payload) => {
  reply.header("x-content-type-options", "nosniff");
  reply.header("x-frame-options", "DENY");
  reply.header("referrer-policy", "no-referrer");
  reply.header("permissions-policy", "camera=(), microphone=(), geolocation=()");
  return payload;
});

app.get("/health", async () => ({ status: "ok", version: "1.0.0" }));
app.get("/v1/providers", async () => ({ providers: providerCapabilities() }));
app.get("/v1/doctor", async () => ({ checks: await runDoctor() }));

const textSchema = z.object({
  text: z.string().max(1_000_000),
  offline: z.boolean().optional().default(true),
  providers: z.array(z.string()).optional()
});
app.post("/v1/scans/text", async (request, reply) => {
  const body = textSchema.parse(request.body);
  const report = await scanText(body.text, { offline: body.offline, providers: body.providers });
  return reply.send(report);
});

app.post("/v1/scans/file", async (request, reply) => {
  const part = await request.file();
  if (!part) return reply.code(400).send({ error: "file is required" });
  const buffer = await part.toBuffer();
  const offline = String(part.fields.offline?.value ?? "true") !== "false";
  const allowRemoteManifests = String(part.fields.allowRemoteManifests?.value ?? "false") === "true";
  const report = await scanBuffer(buffer, part.filename, { offline, allowRemoteManifests });
  return reply.send(report);
});

const urlSchema = z.object({
  url: z.string().url(),
  providers: z.array(z.string()).optional(),
  allowRemoteManifests: z.boolean().optional().default(false)
});
app.post("/v1/scans/url", async (request, reply) => {
  const body = urlSchema.parse(request.body);
  const report = await scanUrl(body.url, { providers: body.providers, allowRemoteManifests: body.allowRemoteManifests });
  return reply.send(report);
});

const reportSchema = z.object({ report: z.any(), format: z.enum(["json", "markdown", "html", "sarif"]) });
app.post("/v1/reports/render", async (request, reply) => {
  const body = reportSchema.parse(request.body);
  const rendered = formatReport(body.report, body.format);
  reply.type(body.format === "html" ? "text/html" : "text/plain");
  return reply.send(rendered);
});

app.setErrorHandler((error, _request, reply) => {
  const status = error instanceof z.ZodError ? 400 : (error as any).statusCode ?? 500;
  reply.code(status).send({ error: error.message, issues: error instanceof z.ZodError ? error.issues : undefined });
});

const host = process.env.MARKPROBE_API_HOST ?? "127.0.0.1";
const port = Number(process.env.MARKPROBE_API_PORT ?? 3211);
await app.listen({ host, port });
