import { ALLOWED_LOG_EXTENSIONS } from './config.js';
import { searchProjects } from './api.js';
import { showNotice, escapeHtml } from './ui.js';

const el = {
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('fileInput'),
  fileInfo: document.getElementById('fileInfo'),
  infoName: document.getElementById('infoName'),
  infoLines: document.getElementById('infoLines'),
  logPaste: document.getElementById('logPaste'),
  analyzeBtn: document.getElementById('analyzeBtn'),
  clearBtn: document.getElementById('clearBtn'),
  resultsSection: document.getElementById('resultsSection'),
  statFound: document.getElementById('statFound'),
  statMissing: document.getElementById('statMissing'),
  statMismatch: document.getElementById('statMismatch'),
  statExceptions: document.getElementById('statExceptions'),
  issuesList: document.getElementById('issuesList'),
};

function bindEvents() {
  el.dropzone.addEventListener('click', () => el.fileInput.click());
  el.dropzone.addEventListener('dragover', e => {
    e.preventDefault();
    el.dropzone.classList.add('dragover');
  });
  el.dropzone.addEventListener('dragleave', () => el.dropzone.classList.remove('dragover'));
  el.dropzone.addEventListener('drop', e => {
    e.preventDefault();
    el.dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  el.fileInput.addEventListener('change', e => {
    if (e.target.files.length) handleFile(e.target.files[0]);
  });

  el.analyzeBtn.addEventListener('click', () => {
    const text = el.logPaste.value.trim();
    if (!text) {
      showNotice('Please drop a log file or paste log text first.');
      return;
    }
    showNotice('');
    analyzeLog(text);
  });

  el.clearBtn.addEventListener('click', () => {
    el.logPaste.value = '';
    el.fileInfo.classList.remove('active');
    el.resultsSection.classList.remove('active');
    showNotice('');
  });
}

async function handleFile(file) {
  showNotice('');
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ALLOWED_LOG_EXTENSIONS.includes(ext)) {
    showNotice('Only .txt or .log files are supported.');
    return;
  }

  try {
    const text = await file.text();
    const lines = text.split(/\r?\n/).length;
    el.infoName.textContent = file.name;
    el.infoLines.textContent = `${lines} lines`;
    el.fileInfo.classList.add('active');
    el.logPaste.value = text;
    analyzeLog(text);
  } catch (err) {
    showNotice(`Failed to read file: ${err.message}`);
  }
}

function parseLogIssues(text) {
  const issues = [];
  const seen = new Set();

  function addIssue(key, issue) {
    if (seen.has(key)) return;
    seen.add(key);
    issues.push(issue);
  }

  // 1. Fabric Loader: Missing / incompatible mod dependency
  const fabricMissingRe = /Mod\s+'([^']+)'\s+\(([^)]+)\)\s+([^\s]+)\s+requires\s+(?:version\s+([^\s]+)\s+or\s+later\s+of|any\s+version\s+of|version\s+([^\s]+)\s+of)\s+([^,
]+),\s+which\s+is\s+(missing|wrong version)/gi;
  for (const m of text.matchAll(fabricMissingRe)) {
    const sourceName = m[1];
    const reqMod = m[6].trim();
    const status = m[7].toLowerCase();
    const cleanMod = reqMod.replace(/^mod\s+/i, '').replace(/['"]/g, '').split(/\s+/)[0];
    addIssue(`fab:${cleanMod}:${status}`, {
      category: status === 'missing' ? 'missing' : 'mismatch',
      severity: 'err',
      title: status === 'missing' ? `Missing Dependency: ${cleanMod}` : `Version Mismatch: ${cleanMod}`,
      description: `Mod <strong>${escapeHtml(sourceName)}</strong> requires <strong>${escapeHtml(reqMod)}</strong>, which is ${status}.`,
      snippet: m[0].trim(),
      query: cleanMod,
    });
  }

  // 2. Forge / NeoForge: Missing mandatory dependency
  const forgeMissingRe = /Mod\s+(\S+)\s+requires\s+(\S+)\s+([^
]+)/gi;
  for (const m of text.matchAll(forgeMissingRe)) {
    if (m[0].toLowerCase().includes('missing') || m[0].toLowerCase().includes('not installed')) {
      const modId = m[2].replace(/['"]/g, '');
      addIssue(`forge:${modId}`, {
        category: 'missing',
        severity: 'err',
        title: `Missing Dependency: ${modId}`,
        description: `<strong>${escapeHtml(m[1])}</strong> requires <strong>${escapeHtml(modId)}</strong> to run.`,
        snippet: m[0].trim(),
        query: modId,
      });
    }
  }

  // 3. Incompatible mods (Fabric)
  const incompatRe = /Mod\s+'([^']+)'\s+\([^)]+\)[^
]*incompatible\s+with\s+([^
.]+)/gi;
  for (const m of text.matchAll(incompatRe)) {
    addIssue(`incomp:${m[1]}:${m[2]}`, {
      category: 'mismatch',
      severity: 'err',
      title: `Incompatible Mod: ${m[1]}`,
      description: `<strong>${escapeHtml(m[1])}</strong> is incompatible with <strong>${escapeHtml(m[2].trim())}</strong>. Remove or replace one of them.`,
      snippet: m[0].trim(),
      query: null,
    });
  }

  // 4. OutOfMemoryError
  if (/java\.lang\.OutOfMemoryError/i.test(text)) {
    addIssue('oom', {
      category: 'exception',
      severity: 'err',
      title: 'Out of Memory (OutOfMemoryError)',
      description: 'Minecraft ran out of allocated RAM. Increase your JVM memory limit (for example, <code>-Xmx4G</code> or <code>-Xmx6G</code>) in your launcher settings.',
      snippet: 'java.lang.OutOfMemoryError',
      query: null,
    });
  }

  // 5. Java version mismatch (UnsupportedClassVersionError)
  const classVerRe = /UnsupportedClassVersionError[^
]+class file version (\d+)/i;
  const cvMatch = text.match(classVerRe);
  if (cvMatch) {
    const versionMap = { '61': 'Java 17', '65': 'Java 21', '69': 'Java 25' };
    const needed = versionMap[cvMatch[1]] || `a newer Java version (class version ${cvMatch[1]})`;
    addIssue('java-ver', {
      category: 'mismatch',
      severity: 'err',
      title: `Java Version Mismatch (Requires ${needed})`,
      description: `One or more mods were compiled with <strong>${needed}</strong>, but your launcher is using an older Java runtime.`,
      snippet: cvMatch[0].trim(),
      query: null,
    });
  }

  // 6. Mixin apply failed
  const mixinRe = /Mixin apply for mod (\S+) failed[^
]*/gi;
  for (const m of text.matchAll(mixinRe)) {
    const modId = m[1];
    addIssue(`mixin:${modId}`, {
      category: 'exception',
      severity: 'err',
      title: `Mixin Crash in Mod: ${modId}`,
      description: `A mixin injection failed in <strong>${escapeHtml(modId)}</strong>. Usually caused by an outdated mod version or a conflict with another mod.`,
      snippet: m[0].trim(),
      query: modId,
    });
  }

  // 7. Generic ClassNotFound / NoClassDefFoundError
  const noClassRe = /(?:NoClassDefFoundError|ClassNotFoundException):\s*([^\s
]+)/gi;
  for (const m of text.matchAll(noClassRe)) {
    const cls = m[1].replace(/\//g, '.');
    addIssue(`noclass:${cls}`, {
      category: 'exception',
      severity: 'warn',
      title: 'Missing Class / Library',
      description: `A required class (<code>${escapeHtml(cls)}</code>) could not be found at runtime. This typically means a missing library mod or wrong Minecraft version.`,
      snippet: m[0].trim(),
      query: null,
    });
  }

  // 8. Non-fatal OSHI Windows counter warning
  if (/OSHI|Perflib 009/i.test(text)) {
    addIssue('oshi', {
      category: 'exception',
      severity: 'warn',
      title: 'Harmless Windows Performance Counter Warning (OSHI)',
      description: 'Windows denied access to performance counters during startup. This is usually harmless and does not cause crashes.',
      snippet: 'OSHI / Perflib 009 access denied',
      query: null,
    });
  }

  return issues;
}

async function analyzeLog(text) {
  const issues = parseLogIssues(text);

  el.statFound.textContent = issues.length;
  el.statMissing.textContent = issues.filter(i => i.category === 'missing').length;
  el.statMismatch.textContent = issues.filter(i => i.category === 'mismatch').length;
  el.statExceptions.textContent = issues.filter(i => i.category === 'exception').length;

  el.issuesList.innerHTML = '';

  if (!issues.length) {
    const okCard = document.createElement('div');
    okCard.className = 'issue-card ok';
    okCard.innerHTML = `
      <div class="issue-head">
        <span class="issue-title">No Common Crash Patterns Detected</span>
        <span class="badge badge-ok">CLEAN</span>
      </div>
      <p class="issue-desc">We didn't spot missing dependencies, version mismatches, Mixin crashes, or memory errors in this log.</p>
    `;
    el.issuesList.appendChild(okCard);
    el.resultsSection.classList.add('active');
    return;
  }

  for (const issue of issues) {
    const card = document.createElement('div');
    card.className = `issue-card ${issue.severity === 'warn' ? 'warn' : ''}`;
    const badgeClass = issue.severity === 'warn' ? 'badge-warn' : 'badge-err';
    const badgeText = issue.category === 'missing' ? 'MISSING' : (issue.category === 'mismatch' ? 'MISMATCH' : 'ERROR');

    card.innerHTML = `
      <div class="issue-head">
        <span class="issue-title">${escapeHtml(issue.title)}</span>
        <span class="badge ${badgeClass}">${badgeText}</span>
      </div>
      <p class="issue-desc">${issue.description}</p>
      <pre class="issue-snippet">${escapeHtml(issue.snippet)}</pre>
      <div class="issue-actions"></div>
    `;

    const actionsDiv = card.querySelector('.issue-actions');
    if (issue.query) {
      const searchUrl = `https://modrinth.com/mods?q=${encodeURIComponent(issue.query)}`;
      const fallbackLink = document.createElement('a');
      fallbackLink.className = 'link-btn';
      fallbackLink.href = searchUrl;
      fallbackLink.target = '_blank';
      fallbackLink.rel = 'noopener';
      fallbackLink.textContent = `Search "${issue.query}" on Modrinth`;
      actionsDiv.appendChild(fallbackLink);

      // Try to resolve exact Modrinth project URL
      searchProjects(issue.query, 1).then(hits => {
        if (hits && hits[0]) {
          fallbackLink.href = `https://modrinth.com/mod/${encodeURIComponent(hits[0].slug)}`;
          fallbackLink.textContent = `Download ${hits[0].title} on Modrinth`;
        }
      }).catch(() => {});
    }

    el.issuesList.appendChild(card);
  }

  el.resultsSection.classList.add('active');
}

bindEvents();
