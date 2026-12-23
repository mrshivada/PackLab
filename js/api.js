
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

export async function downloadFileBlob(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`İndirme hatası ${res.status}`);
  return res.blob();
}
