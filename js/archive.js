export async function sha1Hex(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-1', arrayBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function parseModpackArchive(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const zip = await JSZip.loadAsync(file);

  let detectedVersion = null;
  let detectedLoader = null;
  let entries = [];

  if (ext === 'mrpack' && zip.file('modrinth.index.json')) {
    const indexText = await zip.file('modrinth.index.json').async('string');
    const indexData = JSON.parse(indexText);

    detectedVersion = indexData.dependencies?.minecraft || null;
    if (indexData.dependencies?.['fabric-loader']) detectedLoader = 'fabric';
    else if (indexData.dependencies?.neoforge) detectedLoader = 'neoforge';
    else if (indexData.dependencies?.forge) detectedLoader = 'forge';
    else if (indexData.dependencies?.['quilt-loader']) detectedLoader = 'quilt';

    const files = (indexData.files || []).filter(f => f.path.endsWith('.jar'));
    entries = files.map(f => ({
      name: f.path.split('/').pop(),
      path: f.path,
      sha1: f.hashes?.sha1 || null,
      fileObj: null,
    }));
  } else {
    const jarPaths = Object.keys(zip.files).filter(
      p => !zip.files[p].dir && p.toLowerCase().endsWith('.jar')
    );
    entries = jarPaths.map(p => ({
      name: p.split('/').pop(),
      path: p,
      sha1: null,
      fileObj: zip.files[p],
    }));
  }

  return { entries, detectedVersion, detectedLoader };
}

export function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
