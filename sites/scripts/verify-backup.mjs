import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { unzipSync } from 'fflate';

export const tables = ['hh_members','hh_businesses','hh_products','hh_photos','hh_events','hh_notifications','hh_audit','hh_limits'];
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export async function verifyBackup(filename) {
  // Bound local verification/extraction memory. Larger installations need provider tooling.
  assert((await stat(filename)).size <= 128_000_000, 'Use provider tooling to restore archives over 128 MB.');
  let expanded=0;const paths=new Set();
  const files = unzipSync(await readFile(filename), { filter: file => {
    assert(file.originalSize <= 32_000_000, 'An archive entry is too large.');
    expanded+=file.originalSize;assert(expanded<=192_000_000 && paths.size<25002, 'Archive exceeds verification limits.');
    assert(!paths.has(file.name), 'Duplicate archive path.');paths.add(file.name);
    assert(file.name === 'database.json' || file.name === 'manifest.json' || /^photos\/[a-f0-9-]{36}\.png$/.test(file.name), 'Unexpected archive path.');
    return true;
  }});
  const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']));
  assert.equal(manifest.format, 'holyhub-backup');
  assert.equal(manifest.version, 1);
  assert.equal(manifest.projectId, 'appgprj_6a8d1bb958ec8191bcc942bec6c48a65');
  assert(Array.isArray(manifest.files));
  assert.equal(Object.keys(files).length, manifest.files.length + 1, 'Extra or missing archive entries.');
  const seen = new Set();
  for (const entry of manifest.files) {
    assert(!seen.has(entry.path), 'Duplicate manifest entry.');
    seen.add(entry.path);
    const bytes = files[entry.path];
    assert(bytes, 'Missing archive entry.');
    assert.equal(bytes.length, entry.size, 'Incomplete archive entry.');
    assert.equal(sha256(bytes), entry.sha256, 'Archive checksum differs.');
  }
  assert(seen.has('database.json'), 'Database checksum is required.');
  const database = JSON.parse(new TextDecoder().decode(files['database.json']));
  assert.deepEqual(Object.keys(database).sort(), [...tables].sort());
  for (const table of tables) assert(Array.isArray(database[table]), 'Invalid database table.');
  const photoPaths = new Set();
  for (const photo of database.hh_photos) {
    assert(/^[a-f0-9-]{36}$/.test(photo.id));
    assert(/^holyhub\/products\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.png$/.test(photo.object_key));
    const name = `photos/${photo.id}.png`;
    assert(seen.has(name), 'A database photo is missing from the archive.');
    photoPaths.add(name);
  }
  assert.equal(seen.size, photoPaths.size + 1, 'Unexpected photo or missing database entry.');
  return { manifest, database, files };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { database } = await verifyBackup(process.argv[2]);
    console.log(JSON.stringify({ verified: true, rows: Object.fromEntries(tables.map(table => [table, database[table].length])), photos: database.hh_photos.length }));
  } catch (error) { console.error('Backup verification failed:', error.message); process.exitCode = 1; }
}
