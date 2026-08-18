#!/usr/bin/env node
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { scanFile, scanText, providerStatus, validateReport } from '../../core/src/index.mjs';
import { formatReport } from '../../report/src/index.mjs';

const VERSION = '1.0.0';
const tty = process.stdout.isTTY;
const ansi = (code, value) => tty ? `\x1b[${code}m${value}\x1b[0m` : value;
const green = value => ansi('32;1', value);
const yellow = value => ansi('33;1', value);
const red = value => ansi('31;1', value);
const blue = value => ansi('36;1', value);
const dim = value => ansi('2', value);

function help() {
  console.log(`MarkProbe ${VERSION}\n\nUsage:\n  markprobe scan <path> [options]\n  markprobe scan --text "content"\n  markprobe scan --stdin\n  markprobe c2pa inspect <path>\n  markprobe providers\n  markprobe doctor\n  markprobe serve [--port 4817]\n\nOptions:\n  --format json|markdown|html|sarif\n  --out <path>\n  --json                       Alias for --format json\n  --recursive                  Scan a directory recursively\n  --max-bytes <number>\n  --allow-remote-manifests\n  --no-claude\n  --no-synthid\n  --fail-on invalid-provenance|verified-ai|provider-error\n  --quiet\n  --help\n  --version\n\nImportant: no supported signal found does not prove human authorship.`);
}

function parseArgs(argv) {
  const positional = [];
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { positional.push(arg); continue; }
    const [rawKey, inline] = arg.slice(2).split('=', 2);
    if (rawKey.startsWith('no-')) { options[rawKey.slice(3)] = false; continue; }
    const booleanKeys = new Set(['recursive','allow-remote-manifests','stdin','json','quiet','help','version']);
    if (booleanKeys.has(rawKey)) { options[rawKey] = true; continue; }
    const value = inline ?? argv[++i];
    if (value === undefined) throw new Error(`Missing value for --${rawKey}`);
    options[rawKey] = value;
  }
  return { positional, options };
}

function badge(status) {
  if (['valid','detected'].includes(status)) return green(status.toUpperCase());
  if (['invalid','error'].includes(status)) return red(status.toUpperCase());
  if (['unavailable','insufficient','unsupported'].includes(status)) return yellow(status.toUpperCase());
  return dim(status.toUpperCase().replaceAll('_',' '));
}

function printHuman(report) {
  console.log(`\n${blue('MARKPROBE')} ${dim(report.reproducibility.markprobeVersion)}\n`);
  console.log(`${dim('INPUT')}\n${'─'.repeat(48)}`);
  console.log(`Name        ${report.input.name || report.input.kind}`);
  console.log(`Type        ${report.input.mime || report.input.kind}`);
  console.log(`Bytes       ${report.input.bytes ?? '-'}`);
  console.log(`SHA-256     ${report.input.sha256.slice(0,16)}…${report.input.sha256.slice(-8)}`);
  console.log(`\n${dim('ASSESSMENT')}\n${'─'.repeat(48)}`);
  const headline = report.summary.headline;
  console.log(headline.includes('INVALID') ? red(headline) : headline.includes('VERIFIED') || headline.includes('DETECTED') ? green(headline) : yellow(headline));
  console.log(report.summary.explanation);
  console.log(`Integrity   ${report.summary.integrity.toUpperCase()}`);
  console.log(`\n${dim('EVIDENCE')}\n${'─'.repeat(48)}`);
  for (const item of report.evidence) {
    console.log(`${item.title}\n  ${item.evidenceClass.padEnd(18)} ${badge(item.status)}`);
    if (item.provider) console.log(`  provider           ${item.provider}`);
    if (Number.isFinite(item.score)) console.log(`  score              ${item.score}`);
  }
  console.log(`\n${yellow('Important:')} absence of a supported signal does not prove human authorship.`);
  console.log(`${dim('Reproduce:')} ${report.reproducibility.command}\n`);
}

async function walk(path) {
  const result = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) result.push(...await walk(full));
    else if (entry.isFile()) result.push(full);
  }
  return result;
}

function shouldFail(report, policy) {
  if (!policy) return false;
  if (policy === 'invalid-provenance') return report.summary.integrity === 'invalid';
  if (policy === 'verified-ai') return report.summary.origin === 'verified_ai_involvement' || report.summary.origin === 'provider_likely_involved';
  if (policy === 'provider-error') return report.evidence.some(x => x.status === 'error');
  throw new Error(`Unknown fail policy: ${policy}`);
}

async function handleScan(positional, options) {
  let reports = [];
  const scanOptions = {
    maxBytes: options['max-bytes'] ? Number(options['max-bytes']) : undefined,
    allowRemoteManifests: Boolean(options['allow-remote-manifests']),
    includeClaude: options.claude !== false,
    includeSynthId: options.synthid !== false
  };
  if (options.text !== undefined) {
    reports = [await scanText(String(options.text), scanOptions)];
  } else if (options.stdin) {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    reports = [await scanText(Buffer.concat(chunks).toString('utf8'), scanOptions)];
  } else {
    const target = positional[0];
    if (!target) throw new Error('scan requires a path, --text, or --stdin.');
    const absolute = resolve(target);
    const info = await stat(absolute);
    if (info.isDirectory()) {
      if (!options.recursive) throw new Error('Target is a directory. Add --recursive.');
      const paths = await walk(absolute);
      for (const path of paths) reports.push(await scanFile(path, scanOptions));
    } else reports = [await scanFile(absolute, scanOptions)];
  }

  const format = options.json ? 'json' : options.format;
  if (options.out) {
    if (reports.length > 1 && !String(options.out).includes('{name}')) throw new Error('For multiple reports, --out must contain {name}.');
    for (const report of reports) {
      const output = formatReport(report, format || 'json');
      const filename = String(options.out).replace('{name}', (report.input.name || 'report').replace(/[^a-z0-9._-]/gi,'_'));
      await writeFile(filename, output, 'utf8');
      if (!options.quiet) console.log(`Wrote ${filename}`);
    }
  } else if (format) {
    if (reports.length === 1) process.stdout.write(formatReport(reports[0], format) + '\n');
    else process.stdout.write(JSON.stringify(reports, null, 2) + '\n');
  } else {
    for (const report of reports) printHuman(report);
  }
  if (reports.some(report => shouldFail(report, options['fail-on']))) process.exitCode = 1;
}

async function doctor() {
  const checks = [];
  checks.push(['Node.js >=22', Number(process.versions.node.split('.')[0]) >= 22, process.versions.node]);
  for (const cmd of ['c2patool','exiftool','ffmpeg']) {
    const result = spawnSync(cmd, ['-version'], { encoding: 'utf8', timeout: 4000, windowsHide: true });
    checks.push([cmd, !result.error && result.status === 0, result.error ? 'not found' : (result.stdout || result.stderr).split('\n')[0]]);
  }
  let c2paSdk = false;
  try { await import('@contentauth/c2pa-node'); c2paSdk = true; } catch {}
  checks.push(['@contentauth/c2pa-node', c2paSdk, c2paSdk ? 'installed' : 'optional dependency missing']);
  checks.push(['Claude detector', Boolean(process.env.MARKPROBE_ANTHROPIC_DETECTOR_URL && process.env.MARKPROBE_ANTHROPIC_DETECTOR_TOKEN), 'official API pending unless configured']);
  checks.push(['SynthID service', Boolean(process.env.MARKPROBE_SYNTHID_URL), process.env.MARKPROBE_SYNTHID_URL || 'not configured']);
  console.log(`MarkProbe doctor\n${'─'.repeat(72)}`);
  for (const [name, ok, detail] of checks) console.log(`${ok ? green('✓') : yellow('○')} ${String(name).padEnd(30)} ${detail}`);
  console.log('\nThe quickstart works without optional tools; cryptographic C2PA validation requires the SDK or c2patool.');
}

async function main() {
  const { positional, options } = parseArgs(process.argv.slice(2));
  if (options.version || positional[0] === 'version') { console.log(VERSION); return; }
  if (options.help || !positional.length && options.text === undefined && !options.stdin) { help(); return; }
  const command = positional.shift();
  if (command === 'scan') return handleScan(positional, options);
  if (command === 'providers') { console.log(JSON.stringify(providerStatus(), null, 2)); return; }
  if (command === 'doctor') return doctor();
  if (command === 'c2pa' && positional.shift() === 'inspect') {
    const target = positional.shift(); if (!target) throw new Error('c2pa inspect requires a path.');
    const report = await scanFile(resolve(target), { includeClaude: false, includeSynthId: false });
    const evidence = report.evidence.find(x => x.method === 'c2pa');
    console.log(JSON.stringify(evidence, null, 2)); return;
  }
  if (command === 'report') {
    const target = positional.shift(); if (!target) throw new Error('report requires a MarkProbe JSON file.');
    const report = JSON.parse(await readFile(target,'utf8'));
    const check = validateReport(report); if (!check.valid) throw new Error(check.errors.join('; '));
    process.stdout.write(formatReport(report, options.format || 'markdown') + '\n'); return;
  }
  if (command === 'serve') {
    if (options.port) process.env.MARKPROBE_PORT = String(options.port);
    const { startStandaloneServer } = await import('../../../apps/api/src/standalone.mjs');
    return startStandaloneServer();
  }
  throw new Error(`Unknown command: ${command}`);
}

main().catch(error => {
  console.error(red(`MarkProbe error: ${error instanceof Error ? error.message : String(error)}`));
  process.exitCode = 2;
});
