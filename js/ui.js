export const elements = {
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('fileInput'),
  fileInfo: document.getElementById('fileInfo'),
  infoName: document.getElementById('infoName'),
  infoMods: document.getElementById('infoMods'),
  infoDetected: document.getElementById('infoDetected'),
  noticeBox: document.getElementById('noticeBox'),
  currentVersion: document.getElementById('currentVersion'),
  targetVersion: document.getElementById('targetVersion'),
  loaderSelect: document.getElementById('loaderSelect'),
  convertBtn: document.getElementById('convertBtn'),
  progressWrap: document.getElementById('progressWrap'),
  progressText: document.getElementById('progressText'),
  progressPct: document.getElementById('progressPct'),
  progressFill: document.getElementById('progressFill'),
  resultsSection: document.getElementById('resultsSection'),
  resultsBody: document.getElementById('resultsBody'),
  downloadBtn: document.getElementById('downloadBtn'),
  logBox: document.getElementById('logBox'),
  logDetails: document.getElementById('logDetails'),
  countAll: document.getElementById('countAll'),
  countOk: document.getElementById('countOk'),
  countErr: document.getElementById('countErr'),
};

export function log(msg) {
  if (!elements.logBox) return;
  const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
  if (elements.logBox.textContent === 'Waiting.' || elements.logBox.textContent === 'Bekleniyor...') {
    elements.logBox.textContent = '';
  }
  elements.logBox.textContent += `[${time}] ${msg}\n`;
  elements.logBox.scrollTop = elements.logBox.scrollHeight;
}

export function clearLog() {
  if (elements.logBox) elements.logBox.textContent = '';
}

export function showNotice(msg) {
  if (!elements.noticeBox) return;
  if (!msg) {
    elements.noticeBox.classList.remove('active');
    elements.noticeBox.textContent = '';
    return;
  }
  elements.noticeBox.textContent = msg;
  elements.noticeBox.classList.add('active');
}

export function setProgress(current, total, text) {
  if (!elements.progressWrap) return;
  elements.progressWrap.classList.add('active');
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  elements.progressFill.style.width = `${pct}%`;
  elements.progressPct.textContent = `${pct}%`;
  elements.progressText.textContent = text;
}

export function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

export function renderTable(modResults, filter) {
  if (!elements.resultsBody) return;
  elements.resultsBody.innerHTML = '';
  const filtered = modResults.filter(r => {
    if (filter === 'ok') return r.status === 'ok';
    if (filter === 'err') return r.status !== 'ok';
    return true;
  });

  for (const r of filtered) {
    const tr = document.createElement('tr');
    const badgeClass = r.status === 'ok' ? 'badge-ok' : (r.status === 'warn' ? 'badge-warn' : 'badge-err');
    const badgeLabel = r.status === 'ok' ? 'OK' : (r.status === 'warn' ? 'WARN' : 'MISSING');

    tr.innerHTML = `
      <td class="mod-name">${escapeHtml(r.name)}</td>
      <td><span class="badge ${badgeClass}">${badgeLabel}</span></td>
      <td>${escapeHtml(r.detail)}</td>
    `;
    elements.resultsBody.appendChild(tr);
  }

  elements.countAll.textContent = modResults.length;
  elements.countOk.textContent = modResults.filter(r => r.status === 'ok').length;
  elements.countErr.textContent = modResults.filter(r => r.status !== 'ok').length;
}
