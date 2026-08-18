(() => {
  "use strict";

  const state = {
    tab: "text",
    file: null,
    report: null,
    scanning: false,
    progressTimer: null
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const textInput = $("#text-input");
  const textCount = $("#text-count");
  const fileInput = $("#file-input");
  const fileChip = $("#file-chip");
  const scanButton = $("#scan-button");
  const progress = $("#scan-progress");
  const resultPanel = $("#result-panel");
  const offlineToggle = $("#offline-toggle");
  const errorDialog = $("#error-dialog");

  init();

  function init() {
    bindTabs();
    bindInputs();
    bindActions();
    loadProviders();
  }

  function bindTabs() {
    $$(".tab").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.tab));
    });
  }

  function switchTab(tab) {
    state.tab = tab;
    $$(".tab").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    });
    $$(".input-panel").forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === tab));
  }

  function bindInputs() {
    textInput.addEventListener("input", updateTextCount);
    fileInput.addEventListener("change", () => setFile(fileInput.files?.[0] ?? null));
    $("#clear-file").addEventListener("click", (event) => {
      event.preventDefault();
      setFile(null);
    });

    const dropZone = $("#drop-zone");
    for (const eventName of ["dragenter", "dragover"]) {
      dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        dropZone.classList.add("dragover");
      });
    }
    for (const eventName of ["dragleave", "drop"]) {
      dropZone.addEventListener(eventName, (event) => {
        event.preventDefault();
        dropZone.classList.remove("dragover");
      });
    }
    dropZone.addEventListener("drop", (event) => setFile(event.dataTransfer?.files?.[0] ?? null));
  }

  function bindActions() {
    scanButton.addEventListener("click", runScan);
    $("#load-demo").addEventListener("click", loadDemoText);
    $("#load-demo-top").addEventListener("click", () => {
      loadDemoText();
      $("#scanner").scrollIntoView({ behavior: "smooth" });
    });
    $("#copy-command").addEventListener("click", copyCommand);
    $$('[data-export]').forEach((button) => button.addEventListener("click", () => exportReport(button.dataset.export)));
  }

  function updateTextCount() {
    const length = textInput.value.length;
    textCount.textContent = `${length.toLocaleString()} character${length === 1 ? "" : "s"}`;
  }

  function loadDemoText() {
    switchTab("text");
    textInput.value = "This is a safe MarkProbe demo. The word e\u200Bvidence contains an invisible zero-width character. A second signal appears here:\u2066controlled\u2069. These characters do not prove AI authorship; the scanner should report them only as metadata evidence.";
    updateTextCount();
    textInput.focus();
  }

  function setFile(file) {
    state.file = file;
    fileInput.value = "";
    if (!file) {
      fileChip.hidden = true;
      return;
    }
    $("#file-name").textContent = file.name;
    $("#file-size").textContent = formatBytes(file.size);
    fileChip.hidden = false;
  }

  async function runScan() {
    if (state.scanning) return;
    try {
      validateInput();
      state.scanning = true;
      scanButton.disabled = true;
      resultPanel.hidden = true;
      startProgress();
      const report = await performRequest();
      completeProgress();
      state.report = report;
      renderReport(report);
      window.setTimeout(() => resultPanel.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    } catch (error) {
      stopProgress();
      showError(error instanceof Error ? error.message : String(error));
    } finally {
      state.scanning = false;
      scanButton.disabled = false;
    }
  }

  function validateInput() {
    if (state.tab === "text" && !textInput.value.trim()) throw new Error("Paste or enter text before running the scan.");
    if (state.tab === "file" && !state.file) throw new Error("Choose a file before running the scan.");
    if (state.tab === "url") {
      let value = $("#url-input").value.trim();
      if (!value) throw new Error("Enter a public HTTP(S) URL before running the scan.");
      if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
      try { new URL(value); } catch { throw new Error("Enter a valid public HTTP(S) URL."); }
    }
  }

  async function performRequest() {
    if (state.tab === "text") {
      return requestJson("/api/scan/text", {
        text: textInput.value,
        offline: offlineToggle.checked,
        providers: ["anthropic.claude", "synthid.local"]
      });
    }
    if (state.tab === "file") {
      const dataBase64 = await readFileBase64(state.file);
      return requestJson("/api/scan/file", {
        name: state.file.name,
        dataBase64,
        offline: offlineToggle.checked,
        allowRemoteManifests: false,
        providers: ["anthropic.claude", "synthid.local"]
      });
    }
    let url = $("#url-input").value.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    return requestJson("/api/scan/url", {
      url,
      allowRemoteManifests: false,
      providers: ["anthropic.claude", "synthid.local"]
    });
  }

  async function requestJson(url, body) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Server returned HTTP ${response.status}`);
    return payload;
  }

  function startProgress() {
    progress.hidden = false;
    const bar = $("#progress-bar");
    const label = $("#progress-label");
    const steps = $$("#progress-steps li");
    steps.forEach((step) => step.classList.remove("done"));
    let index = 0;
    const labels = ["Fingerprinting bytes", "Inspecting media signature", "Executing evidence adapters", "Normalizing provider output", "Assembling reproducible report"];
    const values = [12, 31, 56, 77, 91];
    bar.style.width = `${values[0]}%`;
    label.textContent = labels[0];
    state.progressTimer = window.setInterval(() => {
      if (index < steps.length) steps[index].classList.add("done");
      index = Math.min(index + 1, labels.length - 1);
      label.textContent = labels[index];
      bar.style.width = `${values[index]}%`;
    }, 390);
  }

  function completeProgress() {
    if (state.progressTimer) window.clearInterval(state.progressTimer);
    state.progressTimer = null;
    $$("#progress-steps li").forEach((step) => step.classList.add("done"));
    $("#progress-bar").style.width = "100%";
    $("#progress-label").textContent = "Report complete";
    window.setTimeout(() => { progress.hidden = true; }, 350);
  }

  function stopProgress() {
    if (state.progressTimer) window.clearInterval(state.progressTimer);
    state.progressTimer = null;
    progress.hidden = true;
  }

  function renderReport(report) {
    const headline = $("#result-headline");
    headline.textContent = report.summary.headline;
    headline.style.color = report.summary.integrity === "invalid"
      ? "var(--red)"
      : report.summary.origin === "unknown"
        ? "var(--yellow)"
        : "var(--green)";
    $("#result-explanation").textContent = report.summary.explanation;
    $("#integrity-value").textContent = report.summary.integrity.toUpperCase();

    const meta = $("#result-meta");
    meta.replaceChildren(
      metaCell("SCAN ID", report.id),
      metaCell("INPUT", report.input.name || report.input.kind),
      metaCell("TYPE", report.input.mime || "text/plain"),
      metaCell("SHA-256", report.input.sha256.slice(0, 18) + "…")
    );

    const stack = $("#evidence-stack");
    stack.replaceChildren(...report.evidence.map((item, index) => evidenceCard(item, index)));
    resultPanel.hidden = false;
  }

  function metaCell(label, value) {
    const container = document.createElement("div");
    const small = document.createElement("span");
    const bold = document.createElement("b");
    small.textContent = label;
    bold.textContent = value;
    bold.title = value;
    container.append(small, bold);
    return container;
  }

  function evidenceCard(item, index) {
    const article = document.createElement("article");
    article.className = "evidence-card";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");

    const rank = document.createElement("span");
    rank.className = "evidence-rank";
    rank.textContent = String(index + 1).padStart(2, "0");

    const title = document.createElement("span");
    title.className = "evidence-title";
    const small = document.createElement("small");
    small.textContent = `${item.evidenceClass.toUpperCase()} / ${item.method.toUpperCase()}`;
    const bold = document.createElement("b");
    bold.textContent = item.title;
    title.append(small, bold);

    const status = document.createElement("span");
    status.className = `status-pill ${item.status}`;
    status.textContent = item.status.replaceAll("_", " ").toUpperCase();

    const chevron = document.createElement("span");
    chevron.className = "evidence-chevron";
    chevron.textContent = "›";
    toggle.append(rank, title, status, chevron);

    const detail = document.createElement("div");
    detail.className = "evidence-detail";
    const explanation = document.createElement("p");
    explanation.textContent = item.explanation;
    const limitations = document.createElement("ul");
    for (const limitation of item.limitations || []) {
      const li = document.createElement("li");
      li.textContent = limitation;
      limitations.append(li);
    }
    const raw = document.createElement("pre");
    raw.textContent = JSON.stringify(item.raw || {}, null, 2);
    detail.append(explanation, limitations, raw);

    toggle.addEventListener("click", () => {
      const open = article.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    article.append(toggle, detail);
    return article;
  }

  async function loadProviders() {
    try {
      const response = await fetch("/api/providers");
      const data = await response.json();
      const table = $("#provider-table");
      for (const provider of data.providers || []) {
        const row = document.createElement("div");
        row.className = "provider-row";
        const name = document.createElement("span");
        name.className = "provider-name";
        const bold = document.createElement("b");
        const small = document.createElement("small");
        bold.textContent = provider.name;
        small.textContent = provider.id;
        name.append(bold, small);
        const evidence = document.createElement("span");
        evidence.className = "provider-cell";
        evidence.textContent = provider.evidenceClass.replaceAll("_", " ");
        const method = document.createElement("span");
        method.className = "provider-cell";
        method.textContent = provider.method;
        const status = document.createElement("span");
        const ready = provider.configured || provider.detectionStatus === "available";
        status.className = `provider-state ${ready ? "ready" : provider.detectionStatus}`;
        status.textContent = ready ? "READY" : provider.detectionStatus.toUpperCase();
        status.title = provider.note;
        row.append(name, evidence, method, status);
        table.append(row);
      }
    } catch {
      const table = $("#provider-table");
      const row = document.createElement("div");
      row.className = "provider-row";
      row.textContent = "Provider registry unavailable.";
      table.append(row);
    }
  }

  async function exportReport(format) {
    if (!state.report) return;
    try {
      let content;
      let mime;
      let extension;
      if (format === "json") {
        content = JSON.stringify(state.report, null, 2) + "\n";
        mime = "application/json";
        extension = "json";
      } else {
        const response = await fetch("/api/report", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ report: state.report, format })
        });
        if (!response.ok) throw new Error(`Report export returned HTTP ${response.status}`);
        content = await response.text();
        mime = format === "html" ? "text/html" : "text/markdown";
        extension = format === "html" ? "html" : "md";
      }
      downloadBlob(content, mime, `markprobe-${state.report.id}.${extension}`);
    } catch (error) {
      showError(error instanceof Error ? error.message : String(error));
    }
  }

  async function copyCommand() {
    if (!state.report) return;
    const button = $("#copy-command");
    try {
      await navigator.clipboard.writeText(state.report.reproducibility.command);
      const original = button.textContent;
      button.textContent = "Copied";
      window.setTimeout(() => { button.textContent = original; }, 1200);
    } catch {
      showError("The browser could not copy the command. Open the JSON report to copy it manually.");
    }
  }

  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error("Unable to read the selected file"));
      reader.onload = () => {
        const value = String(reader.result || "");
        resolve(value.slice(value.indexOf(",") + 1));
      };
      reader.readAsDataURL(file);
    });
  }

  function downloadBlob(content, mime, filename) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function showError(message) {
    $("#error-message").textContent = message;
    if (typeof errorDialog.showModal === "function") errorDialog.showModal();
    else window.alert(message);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KiB`;
    return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  }
})();
