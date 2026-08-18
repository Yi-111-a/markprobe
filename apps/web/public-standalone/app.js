const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
let selectedFile = null;
let currentReport = null;

function setServiceState(ok) {
  const el = $('#serviceState');
  el.textContent = ok ? '●  LOCAL ENGINE READY' : '●  ENGINE OFFLINE';
  el.classList.toggle('online', ok);
}

async function loadProviders() {
  try {
    const response = await fetch('/api/providers');
    const data = await response.json();
    renderProviders(data.providers || []);
    setServiceState(response.ok);
  } catch { setServiceState(false); }
}

function renderProviders(providers) {
  const grid = $('#providerGrid'); grid.replaceChildren();
  for (const provider of providers) {
    const card = document.createElement('article'); card.className = 'provider-card';
    const top = document.createElement('div'); top.className = 'provider-top';
    const title = document.createElement('h3'); title.textContent = provider.name;
    const state = document.createElement('span'); state.className = `state ${/pending|unavailable/.test(provider.detectionStatus) && !provider.configured ? 'pending' : ''}`;
    state.textContent = provider.configured ? 'READY' : provider.detectionStatus.replaceAll('_',' ').toUpperCase();
    top.append(title,state);
    const copy = document.createElement('p'); copy.textContent = provider.method;
    const meta = document.createElement('div'); meta.className = 'provider-meta';
    const line1 = document.createElement('span'); line1.textContent = `EVIDENCE · ${provider.evidenceClass.toUpperCase()}`;
    const line2 = document.createElement('span'); line2.textContent = `VERIFIED · ${provider.lastVerified}`;
    meta.append(line1,line2); card.append(top,copy,meta); grid.append(card);
  }
}

function setTab(name) {
  $$('.tab').forEach(button => button.classList.toggle('active', button.dataset.tab === name));
  $$('.tab-panel').forEach(panel => panel.classList.toggle('active', panel.id === `panel-${name}`));
}

$$('.tab').forEach(button => button.addEventListener('click', () => setTab(button.dataset.tab)));
$('#textInput').addEventListener('input', event => $('#charCount').textContent = `${[...event.target.value].length.toLocaleString()} characters`);

const dropzone = $('#dropzone');
dropzone.addEventListener('click', () => $('#fileInput').click());
dropzone.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') $('#fileInput').click(); });
for (const type of ['dragenter','dragover']) dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.add('drag'); });
for (const type of ['dragleave','drop']) dropzone.addEventListener(type, event => { event.preventDefault(); dropzone.classList.remove('drag'); });
dropzone.addEventListener('drop', event => selectFile(event.dataTransfer.files[0]));
$('#fileInput').addEventListener('change', event => selectFile(event.target.files[0]));

function selectFile(file) {
  selectedFile = file || null;
  const line = $('#selectedFile');
  if (!file) { line.classList.add('hidden'); $('#scanFileButton').disabled = true; return; }
  line.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB · ${file.type || 'unknown type'}`;
  line.classList.remove('hidden'); $('#scanFileButton').disabled = false;
}

function sleep(ms) { return new Promise(resolve => setTimeout(resolve,ms)); }
async function progressStart() {
  $('#progress').classList.remove('hidden'); $('#results').classList.add('hidden');
  for (const li of $$('#progress li')) { li.classList.remove('done'); li.querySelector('span').textContent = '○'; }
  for (const step of ['fingerprint','mime']) {
    await sleep(110); const li = $(`[data-step="${step}"]`); li.classList.add('done'); li.querySelector('span').textContent = '✓';
  }
}
async function progressFinish() {
  for (const step of ['c2pa','signals','providers','aggregate']) {
    await sleep(90); const li = $(`[data-step="${step}"]`); li.classList.add('done'); li.querySelector('span').textContent = '✓';
  }
  await sleep(160); $('#progress').classList.add('hidden');
}

async function requestScan(url, payload) {
  await progressStart();
  const response = await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
  const data = await response.json();
  await progressFinish();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  renderReport(data);
}

$('#scanTextButton').addEventListener('click', async () => {
  const text = $('#textInput').value;
  if (!text.trim()) return alert('Paste some text first.');
  try { await requestScan('/api/scan/text',{text,name:'pasted-text.txt'}); } catch(error) { alert(error.message); }
});
$('#scanFileButton').addEventListener('click', async () => {
  if (!selectedFile) return;
  try {
    const dataBase64 = await fileToBase64(selectedFile);
    await requestScan('/api/scan/file',{name:selectedFile.name,mime:selectedFile.type,dataBase64});
  } catch(error) { alert(error.message); }
});
$('#demoButton').addEventListener('click', async () => {
  try { await requestScan('/api/scan/demo',{}); } catch(error) { alert(error.message); }
});

function fileToBase64(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error); reader.readAsDataURL(file);
  });
}

function renderReport(report) {
  currentReport = report;
  $('#headline').textContent = report.summary.headline;
  $('#summary').textContent = report.summary.explanation;
  $('#integrity').textContent = report.summary.integrity.toUpperCase();
  $('#integrity').style.color = report.summary.integrity === 'valid' ? 'var(--green)' : report.summary.integrity === 'invalid' ? 'var(--red)' : 'var(--yellow)';
  $('#reportName').textContent = report.input.name || report.input.kind;
  $('#reportHash').textContent = report.input.sha256;
  $('#reportTime').textContent = new Date(report.createdAt).toLocaleString();
  const list = $('#evidenceList'); list.replaceChildren();
  for (const item of report.evidence) {
    const node = $('#evidenceTemplate').content.firstElementChild.cloneNode(true);
    node.dataset.class = item.evidenceClass;
    node.querySelector('.evidence-class').textContent = item.evidenceClass.replaceAll('_',' ');
    const status = node.querySelector('.evidence-status'); status.textContent = item.status.replaceAll('_',' '); status.dataset.status = item.status;
    node.querySelector('h4').textContent = item.title;
    node.querySelector('.evidence-copy').textContent = item.explanation;
    if (Number.isFinite(item.score) || Number.isFinite(item.threshold)) {
      const row = node.querySelector('.score-row'); row.classList.remove('hidden');
      row.querySelector('.score').textContent = Number.isFinite(item.score) ? item.score : '—';
      row.querySelector('.threshold').textContent = Number.isFinite(item.threshold) ? item.threshold : '—';
    }
    const limitations = node.querySelector('.limitations');
    for (const text of item.limitations || []) { const li=document.createElement('li'); li.textContent=text; limitations.append(li); }
    node.querySelector('.raw').textContent = JSON.stringify(item.raw || {},null,2);
    list.append(node);
  }
  for (const [selector,format] of [['#jsonDownload','json'],['#htmlDownload','html'],['#mdDownload','markdown']]) {
    $(selector).href = `/api/reports/${report.id}?format=${format}`;
  }
  $('#results').classList.remove('hidden');
  $('#results').scrollIntoView({behavior:'smooth',block:'start'});
}

$('#copyCommand').addEventListener('click', async event => {
  if (!currentReport) return;
  await navigator.clipboard.writeText(currentReport.reproducibility.command);
  const old = event.target.textContent; event.target.textContent = 'COPIED'; setTimeout(()=>event.target.textContent=old,1000);
});

loadProviders();
