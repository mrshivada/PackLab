import { ALLOWED_EXTENSIONS } from './config.js';
import { resolveHashes, getProjectsBatch } from './api.js';
import { sha1Hex, parseModpackArchive } from './archive.js';
import { showNotice, setProgress, escapeHtml } from './ui.js';

const el = {
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('fileInput'),
  fileInfo: document.getElementById('fileInfo'),
  infoName: document.getElementById('infoName'),
  infoMods: document.getElementById('infoMods'),
  infoDetected: document.getElementById('infoDetected'),
  resultsSection: document.getElementById('resultsSection'),
  statTotal: document.getElementById('statTotal'),
  statClient: document.getElementById('statClient'),
  statServer: document.getElementById('statServer'),
  statIssues: document.getElementById('statIssues'),
  issuesPanel: document.getElementById('issuesPanel'),
  issuesList: document.getElementById('issuesList'),
  issueCountBadge: document.getElementById('issueCountBadge'),
  categoryFilter: document.getElementById('categoryFilter'),
  analyzerBody: document.getElementById('analyzerBody'),
};

const CATEGORY_LABELS = {
  optimization: 'Performance',
  technology: 'Technology',
  magic: 'Magic',
  library: 'Library',
  utility: 'Utility',
  adventure: 'Adventure',
  decoration: 'Decoration',
  worldgen: 'Worldgen',
  food: 'Food',
  equipment: 'Equipment',
  mobs: 'Mobs',
  storage: 'Storage',
  social: 'Social',
  cursed: 'Cursed',
  economy: 'Economy',
  'game-mechanics': 'Mechanics',
  management: 'Management',
  minigame: 'Minigame',
  transportation: 'Transport',
};

const state = {
  mods: [],
  issues: [],
  sideFilter: 'all',
  categoryFilter: 'all',
};

function formatCategory(slug) {
  if (!slug) return 'Other';
  return CATEGORY_LABELS[slug] || slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, ' ');
}

function getSideType(project) {
  if (!project) return 'unknown';
  const c = project.client_side;
  const s = project.server_side;
  if (c === 'required' && s === 'unsupported') return 'client';
  if (c === 'optional' && s === 'unsupported') return 'client';
  if (s === 'required' && c === 'unsupported') return 'server';
  if (s === 'optional' && c === 'unsupported') return 'server';
  return 'both';
}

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

  document.querySelectorAll('.tab[data-side]').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab[data-side]').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      state.sideFilter = tab.dataset.side;
      renderTable();
    });
  });

  el.categoryFilter.addEventListener('change', e => {
    state.categoryFilter = e.target.value;
    renderTable();
  });
}

async function handleFile(file) {
  showNotice('');
  el.resultsSection.classList.remove('active');
  el.issuesPanel.style.display = 'none';

  const ext = file.name.split('.').pop().toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    showNotice('Only .mrpack or .zip files are supported.');
    return;
  }

  try {
    setProgress(0, 100, `Reading ${file.name}...`);
    const parsed = await parseModpackArchive(file);
    if (!parsed.entries.length) {
      showNotice('No mods (.jar) were found inside the archive.');
      return;
    }

    el.infoName.textContent = file.name;
    el.infoMods.textContent = `${parsed.entries.length} mods`;
    el.infoDetected.textContent = parsed.detectedVersion
      ? `Detected: ${parsed.detectedVersion} (${parsed.detectedLoader || '?'})`
      : 'No manifest metadata';
    el.fileInfo.classList.add('active');

    setProgress(15, 100, 'Calculating SHA-1 hashes...');
    for (let i = 0; i < parsed.entries.length; i++) {
      const entry = parsed.entries[i];
      if (!entry.sha1 && entry.fileObj) {
        const buf = await entry.fileObj.async('arraybuffer');
        entry.sha1 = await sha1Hex(buf);
      }
      if ((i + 1) % 5 === 0 || i === parsed.entries.length - 1) {
        const pct = 15 + Math.round(((i + 1) / parsed.entries.length) * 35);
        setProgress(pct, 100, `Hashed (${i + 1}/${parsed.entries.length})`);
      }
    }

    const hashes = parsed.entries.map(e => e.sha1).filter(Boolean);
    setProgress(55, 100, `Querying ${hashes.length} mods on Modrinth...`);
    const versionMap = await resolveHashes(hashes);

    const projectIds = Object.values(versionMap).map(v => v.project_id).filter(Boolean);
    setProgress(75, 100, 'Fetching project details & categories...');
    const projects = await getProjectsBatch(projectIds);
    const projectMap = new Map(projects.map(p => [p.id, p]));

    const installedIds = new Set(projectIds);
    const depIdsToFetch = new Set();

    Object.values(versionMap).forEach(ver => {
      (ver.dependencies || []).forEach(dep => {
        if (dep.project_id && (dep.dependency_type === 'required' || dep.dependency_type === 'incompatible')) {
          if (!projectMap.has(dep.project_id)) {
            depIdsToFetch.add(dep.project_id);
          }
        }
      });
    });

    if (depIdsToFetch.size > 0) {
      setProgress(90, 100, 'Resolving missing/incompatible dependency names...');
      const extraProjects = await getProjectsBatch([...depIdsToFetch]);
      extraProjects.forEach(p => projectMap.set(p.id, p));
    }

    const mods = [];
    const issues = [];
    const seenIssues = new Set();
    const allCategories = new Set();

    for (const entry of parsed.entries) {
      const ver = entry.sha1 ? versionMap[entry.sha1] : null;
      const proj = ver ? projectMap.get(ver.project_id) : null;
      const categories = (proj?.categories || []).map(formatCategory);
      categories.forEach(c => allCategories.add(c));
      const side = getSideType(proj);

      const missingDeps = [];
      const incompatibleDeps = [];

      if (ver?.dependencies) {
        for (const dep of ver.dependencies) {
          if (!dep.project_id) continue;
          const depProj = projectMap.get(dep.project_id);
          const depName = depProj?.title || dep.project_id;
          const depSlug = depProj?.slug || dep.project_id;

          if (dep.dependency_type === 'required' && !installedIds.has(dep.project_id)) {
            missingDeps.push({ id: dep.project_id, name: depName, slug: depSlug });
            const key = `req:${proj?.id}:${dep.project_id}`;
            if (!seenIssues.has(key)) {
              seenIssues.add(key);
              issues.push({
                type: 'missing',
                modName: proj?.title || entry.name,
                targetName: depName,
                targetSlug: depSlug,
              });
            }
          } else if (dep.dependency_type === 'incompatible' && installedIds.has(dep.project_id)) {
            incompatibleDeps.push({ id: dep.project_id, name: depName, slug: depSlug });
            const key = `inc:${[proj?.id, dep.project_id].sort().join(':')}`;
            if (!seenIssues.has(key)) {
              seenIssues.add(key);
              issues.push({
                type: 'conflict',
                modName: proj?.title || entry.name,
                targetName: depName,
                targetSlug: depSlug,
              });
            }
          }
        }
      }

      mods.push({
        fileName: entry.name,
        title: proj?.title || entry.name,
        slug: proj?.slug || null,
        side,
        categories: categories.length ? categories : ['Unmatched'],
        missingDeps,
        incompatibleDeps,
        matched: Boolean(proj),
      });
    }

    state.mods = mods;
    state.issues = issues;
    state.sideFilter = 'all';
    state.categoryFilter = 'all';

    // Populate stats
    el.statTotal.textContent = mods.length;
    el.statClient.textContent = mods.filter(m => m.side === 'client').length;
    el.statServer.textContent = mods.filter(m => m.side === 'server').length;
    el.statIssues.textContent = issues.length;

    // Populate category dropdown
    el.categoryFilter.innerHTML = '<option value="all">All Categories</option>';
    [...allCategories].sort().forEach(cat => {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      el.categoryFilter.appendChild(opt);
    });

    renderIssues();
    renderTable();
    el.resultsSection.classList.add('active');
    setProgress(100, 100, `Analysis complete — ${mods.length} mods scanned.`);
  } catch (err) {
    showNotice(`Failed to analyze archive: ${err.message}`);
  }
}

function renderIssues() {
  if (!state.issues.length) {
    el.issuesPanel.style.display = 'none';
    return;
  }

  el.issuesPanel.style.display = 'flex';
  el.issueCountBadge.textContent = `${state.issues.length} issue${state.issues.length > 1 ? 's' : ''}`;
  el.issuesList.innerHTML = '';

  for (const issue of state.issues) {
    const card = document.createElement('div');
    card.className = 'issue-card';
    if (issue.type === 'missing') {
      card.innerHTML = `
        <div class="issue-head">
          <span class="issue-title">Missing Dependency: ${escapeHtml(issue.targetName)}</span>
          <span class="badge badge-err">REQUIRED</span>
        </div>
        <p class="issue-desc"><strong>${escapeHtml(issue.modName)}</strong> requires <strong>${escapeHtml(issue.targetName)}</strong>, which was not found in this pack.</p>
        <div class="issue-actions">
          <a class="link-btn" href="https://modrinth.com/mod/${encodeURIComponent(issue.targetSlug)}" target="_blank" rel="noopener">Download on Modrinth</a>
        </div>
      `;
    } else {
      card.innerHTML = `
        <div class="issue-head">
          <span class="issue-title">Mod Conflict: ${escapeHtml(issue.modName)} &amp; ${escapeHtml(issue.targetName)}</span>
          <span class="badge badge-err">INCOMPATIBLE</span>
        </div>
        <p class="issue-desc">Modrinth marks <strong>${escapeHtml(issue.modName)}</strong> and <strong>${escapeHtml(issue.targetName)}</strong> as incompatible with each other.</p>
      `;
    }
    el.issuesList.appendChild(card);
  }
}

function renderTable() {
  el.analyzerBody.innerHTML = '';

  const filtered = state.mods.filter(m => {
    if (state.sideFilter === 'issues' && !(m.missingDeps.length || m.incompatibleDeps.length)) return false;
    if (['client', 'server', 'both'].includes(state.sideFilter) && m.side !== state.sideFilter) return false;
    if (state.categoryFilter !== 'all' && !m.categories.includes(state.categoryFilter)) return false;
    return true;
  });

  if (!filtered.length) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="4" style="text-align:center;color:var(--text-dim);">No mods match the current filter.</td>';
    el.analyzerBody.appendChild(tr);
    return;
  }

  for (const m of filtered) {
    const tr = document.createElement('tr');
    const sideBadge =
      m.side === 'client' ? '<span class="badge badge-warn">CLIENT</span>' :
      m.side === 'server' ? '<span class="badge badge-ok">SERVER</span>' :
      m.side === 'both' ? '<span class="badge badge-ok">BOTH</span>' :
      '<span class="badge badge-warn">UNKNOWN</span>';

    const catTags = m.categories.slice(0, 3).map(c => `<span class="cat-tag">${escapeHtml(c)}</span>`).join('');

    let depHtml = '<span style="color:var(--text-dim);">OK</span>';
    if (m.missingDeps.length || m.incompatibleDeps.length) {
      const parts = [];
      m.missingDeps.forEach(d => {
        parts.push(`<a class="inline-link" href="https://modrinth.com/mod/${encodeURIComponent(d.slug)}" target="_blank" rel="noopener">Missing: ${escapeHtml(d.name)}</a>`);
      });
      m.incompatibleDeps.forEach(d => {
        parts.push(`<span class="badge badge-err">Conflict: ${escapeHtml(d.name)}</span>`);
      });
      depHtml = parts.join('<br>');
    }

    const nameHtml = m.slug
      ? `<a class="inline-link mod-name" href="https://modrinth.com/mod/${encodeURIComponent(m.slug)}" target="_blank" rel="noopener">${escapeHtml(m.title)}</a>`
      : `<span class="mod-name">${escapeHtml(m.title)}</span>`;

    tr.innerHTML = `
      <td>${nameHtml}</td>
      <td>${sideBadge}</td>
      <td><div class="tag-row">${catTags}</div></td>
      <td>${depHtml}</td>
    `;
    el.analyzerBody.appendChild(tr);
  }
}

bindEvents();
