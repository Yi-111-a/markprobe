"use client";

import { useEffect, useMemo, useState } from "react";

type Evidence = {
  id: string;
  method: string;
  provider?: string;
  evidenceClass: string;
  status: string;
  title: string;
  explanation: string;
  limitations: string[];
  raw?: unknown;
};

type ScanReport = {
  id: string;
  createdAt: string;
  input: { kind: string; name?: string; mime?: string; bytes?: number; sha256: string };
  summary: { origin: string; integrity: string; headline: string; explanation: string };
  evidence: Evidence[];
  reproducibility: { command: string };
};

type Provider = {
  id: string;
  name: string;
  method: string;
  evidenceClass: string;
  detectionStatus: string;
  configured: boolean;
  note: string;
};

const API = process.env.NEXT_PUBLIC_MARKPROBE_API_URL ?? "http://127.0.0.1:3211";

export default function MarkProbeApp() {
  const [tab, setTab] = useState<"text" | "file" | "url">("text");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [offline, setOffline] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`${API}/v1/providers`).then((response) => response.json()).then((data) => setProviders(data.providers ?? [])).catch(() => undefined);
  }, []);

  const canScan = useMemo(() => tab === "text" ? Boolean(text.trim()) : tab === "file" ? Boolean(file) : Boolean(url.trim()), [tab, text, file, url]);

  async function scan() {
    if (!canScan || scanning) return;
    setScanning(true); setError(""); setReport(null);
    try {
      let response: Response;
      if (tab === "text") {
        response = await fetch(`${API}/v1/scans/text`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, offline }) });
      } else if (tab === "file") {
        const body = new FormData(); body.set("file", file!); body.set("offline", String(offline)); body.set("allowRemoteManifests", "false");
        response = await fetch(`${API}/v1/scans/file`, { method: "POST", body });
      } else {
        const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        response = await fetch(`${API}/v1/scans/url`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: normalized }) });
      }
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
      setReport(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally { setScanning(false); }
  }

  async function exportReport(format: "json" | "html" | "markdown") {
    if (!report) return;
    let content = JSON.stringify(report, null, 2); let type = "application/json"; let extension = "json";
    if (format !== "json") {
      const response = await fetch(`${API}/v1/reports/render`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ report, format }) });
      content = await response.text(); type = format === "html" ? "text/html" : "text/markdown"; extension = format === "html" ? "html" : "md";
    }
    const href = URL.createObjectURL(new Blob([content], { type }));
    const anchor = document.createElement("a"); anchor.href = href; anchor.download = `markprobe-${report.id}.${extension}`; anchor.click(); URL.revokeObjectURL(href);
  }

  function loadDemo() {
    setTab("text");
    setText("This safe demo contains e\u200Bvidence with a zero-width character and \u2066controlled\u2069 bidi formatting. These are metadata signals, not proof of AI authorship.");
  }

  return <>
    <header className="next-header"><div className="next-brand"><span>◉</span> MARKPROBE <small>1.0</small></div><nav><a href="#scan">Scanner</a><a href="#providers">Observatory</a><a href="#layers">Evidence model</a></nav></header>
    <main className="next-main">
      <section className="next-hero"><div className="next-kicker">OPEN-SOURCE AI PROVENANCE INSPECTOR</div><h1>IS IT AI?</h1><h2>DON&apos;T GUESS.<br/><strong>INSPECT THE EVIDENCE.</strong></h2><p>Scan watermarks, C2PA Content Credentials, metadata and hidden signals without pretending they are one universal AI percentage.</p><button onClick={() => document.querySelector("#scan")?.scrollIntoView({ behavior: "smooth" })}>START A SCAN ↓</button></section>
      <section id="scan" className="next-section"><div className="next-section-title"><span>01 / SCAN LAB</span><h2>Bring the content.<br/>MarkProbe separates the evidence.</h2></div>
        <div className="next-scanner">
          <div className="next-toolbar"><div>{(["text","file","url"] as const).map((value) => <button key={value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{value.toUpperCase()}</button>)}</div><label><input type="checkbox" checked={offline} onChange={(event) => setOffline(event.target.checked)}/> Offline mode</label></div>
          {tab === "text" && <div className="next-input"><textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Paste text here…"/><button className="next-demo" onClick={loadDemo}>Insert demo signal</button></div>}
          {tab === "file" && <label className="next-drop"><input type="file" onChange={(event) => setFile(event.target.files?.[0] ?? null)}/><b>{file ? file.name : "Drop or choose a file"}</b><span>Images, audio, video, PDF and text files</span></label>}
          {tab === "url" && <div className="next-url"><input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com/asset.png"/></div>}
          <div className="next-run"><p>No signal ≠ human. Metadata ≠ cryptographic proof.</p><button disabled={!canScan || scanning} onClick={scan}>{scanning ? "SCANNING…" : "RUN EVIDENCE SCAN →"}</button></div>
        </div>
        {error && <div className="next-error">{error}</div>}
        {report && <section className="next-result"><div className="next-verdict"><span>ORIGIN ASSESSMENT</span><h3>{report.summary.headline}</h3><p>{report.summary.explanation}</p><b>INTEGRITY / {report.summary.integrity.toUpperCase()}</b></div><div className="next-meta"><span>{report.input.name ?? report.input.kind}</span><span>{report.input.mime ?? "text/plain"}</span><span>{report.input.sha256.slice(0,24)}…</span></div><div className="next-exports"><button onClick={() => exportReport("json")}>JSON</button><button onClick={() => exportReport("html")}>HTML</button><button onClick={() => exportReport("markdown")}>MARKDOWN</button></div><div className="next-evidence">{report.evidence.map((item, index) => <details key={item.id}><summary><i>{String(index+1).padStart(2,"0")}</i><span><small>{item.evidenceClass} / {item.method}</small><b>{item.title}</b></span><em className={item.status}>{item.status}</em></summary><p>{item.explanation}</p><ul>{item.limitations.map((line) => <li key={line}>{line}</li>)}</ul><pre>{JSON.stringify(item.raw ?? {}, null, 2)}</pre></details>)}</div><div className="next-warning">No supported signal found is not proof of human authorship.</div></section>}
      </section>
      <section id="providers" className="next-section"><div className="next-section-title"><span>02 / PROVIDER OBSERVATORY</span><h2>What can actually be verified today?</h2></div><div className="next-providers">{providers.map((provider) => <article key={provider.id}><div><b>{provider.name}</b><small>{provider.id}</small></div><p>{provider.method}</p><em className={provider.configured || provider.detectionStatus === "available" ? "ready" : "pending"}>{provider.configured || provider.detectionStatus === "available" ? "READY" : provider.detectionStatus.toUpperCase()}</em></article>)}</div></section>
      <section id="layers" className="next-section"><div className="next-section-title"><span>03 / EVIDENCE MODEL</span><h2>Four layers. Never one misleading score.</h2></div><div className="next-layers"><article><b>01</b><h3>Cryptographic</h3><p>C2PA signatures, asset bindings and provenance chains.</p></article><article><b>02</b><h3>Keyed watermark</h3><p>Provider-specific or known-key statistical detection.</p></article><article><b>03</b><h3>Metadata</h3><p>EXIF, PDF, container tags and hidden Unicode.</p></article><article><b>04</b><h3>Heuristic</h3><p>Optional classifiers, kept separate from official watermarks.</p></article></div></section>
    </main>
    <footer className="next-footer">MARKPROBE / APACHE-2.0 / 2026</footer>
  </>;
}
