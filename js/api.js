import { MODRINTH_API } from './config.js';

async function fetchJson(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function resolveHashes(hashes) {
  if (!hashes.length) return {};
  return fetchJson(`${MODRINTH_API}/version_files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hashes, algorithm: 'sha1' }),
  });
}

export async function getProjectVersions(projectId, loader, gameVersion) {
  const params = new URLSearchParams({
    loaders: JSON.stringify([loader]),
    game_versions: JSON.stringify([gameVersion]),
  });
  return fetchJson(`${MODRINTH_API}/project/${projectId}/version?${params.toString()}`);
}

export async function getProjectsBatch(projectIds) {
  if (!projectIds.length) return [];
  const unique = [...new Set(projectIds)];
  const chunks = [];
  for (let i = 0; i < unique.length; i += 100) {
    chunks.push(unique.slice(i, i + 100));
  }
  const results = [];
  for (const chunk of chunks) {
    const idsParam = encodeURIComponent(JSON.stringify(chunk));
    const data = await fetchJson(`${MODRINTH_API}/projects?ids=${idsParam}`);
    if (Array.isArray(data)) results.push(...data);
  }
  return results;
}

export async function searchProjects(query, limit = 5) {
  const params = new URLSearchParams({
    query,
    limit: String(limit),
    facets: JSON.stringify([['project_type:mod']]),
  });
  const data = await fetchJson(`${MODRINTH_API}/search?${params.toString()}`);
  return data.hits || [];
}

export async function downloadFileBlob(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download error ${res.status}`);
  return res.blob();
}
