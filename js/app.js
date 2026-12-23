import { ALLOWED_EXTENSIONS, REPORT_FILENAME } from './config.js';
import { elements, log, clearLog, showNotice, setProgress, renderTable } from './ui.js';
import { resolveHashes, getProjectVersions, downloadFileBlob } from './api.js';
import { sha1Hex, parseModpackArchive, triggerDownload } from './archive.js';

const MAX_HISTORY = 5;
const CONCURRENCY = 5; 
const DB_NAME = 'PackConverterDB';
const STORE_NAME = 'history';

const state = {
  file: null,
  entries: [],
  detectedVersion: null,
  detectedLoader: null,
  modResults: [],
  filter: 'all',
  zipBlob: null,
  outputName: 'converted-modpack.zip',
  history: [],
};

const historySection = document.getElementById('historySection');
const historyList = document.getElementById('historyList');

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadHistory() {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      state.history = (req.result || []).sort((a, b) => b.id - a.id).slice(0, MAX_HISTORY);
      renderHistory();
    };
  } catch (err) {
    console.error('History load error:', err);
  }
}

async function addConversionToHistory(oldName, oldVersion, newVersion, zipBlob, outputFilename) {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    store.add({
      oldName,
      oldVersion,
      newVersion,
      zipBlob,
      outputFilename,
      createdAt: Date.now(),
    });

    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });

    const allTx = db.transaction(STORE_NAME, 'readwrite');
    const allStore = allTx.objectStore(STORE_NAME);
    const getAllReq = allStore.getAll();

    getAllReq.onsuccess = () => {
      const items = (getAllReq.result || []).sort((a, b) => b.id - a.id);
      if (items.length > MAX_HISTORY) {
        items.slice(MAX_HISTORY).forEach(oldItem => allStore.delete(oldItem.id));
      }
      state.history = items.slice(0, MAX_HISTORY);
      renderHistory();
    };
  } catch (err) {
    console.error('History save error:', err);
  }
}

function renderHistory() {
  if (!historySection || !historyList) return;

  if (state.history.length === 0) {
    historySection.style.display = 'none';
    return;
  }

  historySection.style.display = 'block';
  historyList.innerHTML = '';

  state.history.forEach(item => {
    const li = document.createElement('li');
    li.className = 'history-item';

    const info = document.createElement('span');
    info.className = 'history-info';
    info.innerHTML = `${item.oldName} ${item.oldVersion} <strong>-&gt;</strong> ${item.newVersion}`;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-download';
    btn.textContent = 'Download';
    btn.addEventListener('click', () => {
      triggerDownload(item.zipBlob, item.outputFilename);
    });

    li.appendChild(info);
    li.appendChild(btn);
    historyList.appendChild(li);
  });
}

function bindEvents() {
  elements.dropzone.addEventListener('click', () => elements.fileInput.click());
  elements.dropzone.addEventListener('dragover', e => {
    e.preventDefault();
    elements.dropzone.classList.add('dragover');
  });
  elements.dropzone.addEventListener('dragleave', () => elements.dropzone.classList.remove('dragover'));
  elements.dropzone.addEventListener('drop', e => {
    e.preventDefault();
    elements.dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  elements.fileInput.addEventListener('change', e => {
    if (e.target.files.length) handleFile(e.target.files[0]);
  });

  document.querySelectorAll('.chip[data-ver]').forEach(btn => {
    btn.addEventListener('click', () => {
      elements.targetVersion.value = btn.dataset.ver;
    });
  });

  document.querySelectorAll('.tab[data-filter]').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.filter = tab.dataset.filter;
      renderTable(state.modResults, state.filter);
    });
  });

  elements.downloadBtn.addEventListener('click', () => {
    if (state.zipBlob) triggerDownload(state.zipBlob, state.outputName);
  });

  elements.convertBtn.addEventListener('click', runConversion);
}

async function handleFile(file) {
  showNotice('');
  state.file = file;
  state.entries = [];
  state.detectedVersion = null;
  state.detectedLoader = null;
  state.zipBlob = null;

  elements.downloadBtn.disabled = true;
  elements.convertBtn.disabled = true;
  elements.resultsSection.classList.remove('active');

  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'rar') {
    showNotice('RAR archives cannot be opened in the browser. Please convert the file to .zip format and upload it again.');
    return;
  }
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    showNotice('Only .mrpack or .zip files are supported.');
    return;
  }

  clearLog();
  log(`Reading file: ${file.name}`);

  try {
    const parsed = await parseModpackArchive(file);
    state.entries = parsed.entries;
    state.detectedVersion = parsed.detectedVersion;
    state.detectedLoader = parsed.detectedLoader;

    if (parsed.detectedVersion) elements.currentVersion.value = parsed.detectedVersion;
    if (parsed.detectedLoader) elements.loaderSelect.value = parsed.detectedLoader;

    if (state.entries.length === 0) {
      showNotice('No mods (.jar) were found inside the archive.');
      return;
    }

    elements.infoName.textContent = file.name;
    elements.infoMods.textContent = `${state.entries.length} mods`;
    elements.infoDetected.textContent = state.detectedVersion
      ? `Detected: ${state.detectedVersion} (${state.detectedLoader || '?'})`
      : 'Enter version manually';

    elements.fileInfo.classList.add('active');
    elements.convertBtn.disabled = false;
    log(`${state.entries.length} mods ready.`);
  } catch (err) {
    log(`Error: ${err.message}`);
    showNotice(`Failed to read file: ${err.message}`);
  }
}

async function runConversion() {
  const curVer = elements.currentVersion.value.trim();
  const tgtVer = elements.targetVersion.value.trim();
  const loader = elements.loaderSelect.value;

  if (!curVer || !tgtVer) {
    showNotice('Please enter both the current version and the target version.');
    return;
  }

  if (state.detectedVersion && state.detectedVersion !== curVer) {
    showNotice(`Warning: Modpack manifest version (${state.detectedVersion}) does not match your entered version (${curVer}). Continuing anyway.`);
  } else {
    showNotice('');
  }

  elements.convertBtn.disabled = true;
  elements.downloadBtn.disabled = true;
  state.modResults = [];
  elements.resultsSection.classList.add('active');
  elements.logDetails.open = true;

  try {
    setProgress(0, state.entries.length, 'Calculating SHA-1 hashes...');
    for (let i = 0; i < state.entries.length; i++) {
      const entry = state.entries[i];
      if (!entry.sha1 && entry.fileObj) {
        const buf = await entry.fileObj.async('arraybuffer');
        entry.sha1 = await sha1Hex(buf);
      }
      if ((i + 1) % 5 === 0 || i === state.entries.length - 1) {
        setProgress(i + 1, state.entries.length, `Hashed (${i + 1}/${state.entries.length})`);
      }
    }

    const hashes = state.entries.map(e => e.sha1).filter(Boolean);
    log(`Querying ${hashes.length} hashes via Modrinth API v2...`);
    const versionMap = await resolveHashes(hashes);

    const outZip = new JSZip();
    const modsFolder = outZip.folder('mods');
    const reportLines = [
      'Modpack Version Converter Report',
      `Source File    : ${state.file.name}`,
      `Current Version: ${curVer}`,
      `Target Version : ${tgtVer}`,
      `Loader         : ${loader}`,
      `Date           : ${new Date().toLocaleString('en-US')}`,
      '----------------------------------------',
      '',
    ];

    let okCount = 0;
    let errCount = 0;
    let doneCount = 0;
    let cursor = 0;

    async function worker() {
      while (cursor < state.entries.length) {
        const idx = cursor++;
        const entry = state.entries[idx];

        const matchedVer = entry.sha1 ? versionMap[entry.sha1] : null;
        if (!matchedVer) {
          errCount++;
          state.modResults.push({ name: entry.name, status: 'err', detail: 'No Modrinth hash match' });
          reportLines.push(`[MISSING] ${entry.name} -> Not found on Modrinth`);
        } else {
          try {
            const versions = await getProjectVersions(matchedVer.project_id, loader, tgtVer);
            if (!versions.length) {
              errCount++;
              state.modResults.push({ name: entry.name, status: 'err', detail: `No ${tgtVer} (${loader}) version` });
              reportLines.push(`[MISSING] ${entry.name} (${matchedVer.project_id}) -> No ${tgtVer} / ${loader} version found`);
            } else {
              const primaryFile = versions[0].files.find(f => f.primary) || versions[0].files[0];
              const jarBlob = await downloadFileBlob(primaryFile.url);

              modsFolder.file(primaryFile.filename, jarBlob);
              okCount++;
              state.modResults.push({ name: entry.name, status: 'ok', detail: primaryFile.filename });
              reportLines.push(`[OK]      ${entry.name} -> ${primaryFile.filename}`);
            }
          } catch (err) {
            errCount++;
            state.modResults.push({ name: entry.name, status: 'warn', detail: err.message });
            reportLines.push(`[ERROR]   ${entry.name} -> ${err.message}`);
          }
        }

        doneCount++;
        setProgress(doneCount, state.entries.length, `Processing (${doneCount}/${state.entries.length}): ${entry.name}`);
        renderTable(state.modResults, state.filter);
      }
    }

    const workers = Array.from(
      { length: Math.min(CONCURRENCY, state.entries.length) },
      () => worker()
    );
    await Promise.all(workers);

    reportLines.push('');
    reportLines.push('----------------------------------------');
    reportLines.push(`Total: ${state.entries.length} | Converted: ${okCount} | Missing/Failed: ${errCount}`);
    outZip.file(REPORT_FILENAME, reportLines.join('\n'));

    setProgress(state.entries.length, state.entries.length, 'Creating ZIP package...');
    state.zipBlob = await outZip.generateAsync({ type: 'blob' });
    const baseName = state.file.name.replace(/\.(mrpack|zip)$/i, '');
    state.outputName = `${baseName}-${tgtVer}-${loader}.zip`;

    await addConversionToHistory(state.file.name, curVer, tgtVer, state.zipBlob, state.outputName);

    elements.downloadBtn.disabled = false;
    setProgress(state.entries.length, state.entries.length, `Done — ${okCount} converted, ${errCount} missing`);
    log(`Finished. ${state.outputName} is ready to download.`);
  } catch (err) {
    log(`Critical error: ${err.message}`);
    showNotice(`Process failed: ${err.message}`);
  } finally {
    elements.convertBtn.disabled = false;
  }
}

bindEvents();
loadHistory();
