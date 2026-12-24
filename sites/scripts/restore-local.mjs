// A destructive production restore is deliberately not exposed here.
// Every invocation creates a NEW isolated local D1/R2 persistence directory.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { verifyBackup, tables, sha256 } from './verify-backup.mjs';

const { database, files } = await verifyBackup(process.argv[2]);
await mkdir('work', { recursive: true });
const sandbox = await mkdtemp(path.resolve('work/r-'));
const state = sandbox;
const config = path.resolve('dist/server/wrangler.json');
const cli = path.resolve('node_modules/wrangler/bin/wrangler.js');
const run = args => {
  assert(args.includes('--local'), 'Only local restore is permitted.');
  const child = spawnSync(process.execPath, [cli,...args,'--config',config,'--persist-to',state], { encoding:'utf8', env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_WRITE_LOGS:'false'}, maxBuffer:8_000_000 });
  if (child.status !== 0) throw new Error(`Local restore command failed: ${child.stderr || child.stdout}`);
  return child.stdout;
};
const literal = value => {
  if(value === null) return 'NULL';
  if(typeof value === 'number' && Number.isFinite(value)) return String(value);
  assert.equal(typeof value,'string');
  return "'"+value.replaceAll("'","''")+"'";
};
let sql='PRAGMA foreign_keys=ON;\n';
for(const migration of (await readdir('drizzle')).filter(name=>name.endsWith('.sql')).sort()) sql += await readFile(path.join('drizzle',migration),'utf8')+'\n';
for(const table of tables) for(const row of database[table]) {
  const columns=Object.keys(row);assert(columns.every(key=>/^[a-z_]+$/.test(key)));
  sql+=`INSERT INTO ${table} (${columns.map(key=>'"'+key+'"').join(',')}) VALUES (${columns.map(key=>literal(row[key])).join(',')});\n`;
}
const sqlFile=path.join(sandbox,'restore.sql');await writeFile(sqlFile,sql);
run(['d1','execute','DB','--local','--file',sqlFile]);
for(const photo of database.hh_photos) {
  const input=path.join(sandbox,photo.id+'.png');await writeFile(input,files[`photos/${photo.id}.png`]);
  run(['r2','object','put','site-creator-r2/'+photo.object_key,'--local','--file',input]);
  const output=path.join(sandbox,photo.id+'.restored.png');
  run(['r2','object','get','site-creator-r2/'+photo.object_key,'--local','--file',output]);
  assert.equal(sha256(await readFile(output)),sha256(files[`photos/${photo.id}.png`]),'Restored photo differs.');
}
const query=tables.map(table=>`SELECT '${table}' name,count(*) total FROM ${table}`).join(';');
const output=run(['d1','execute','DB','--local','--command',query,'--json']);
const result=JSON.parse(output.slice(output.indexOf('[')));
assert.equal(result.length,tables.length,'Missing restored table check.');
for(const item of result) for(const row of item.results) assert.equal(row.total,database[row.name].length,'Restored table count differs.');
const integrity=run(['d1','execute','DB','--local','--command','PRAGMA foreign_key_check','--json']);
assert.equal(JSON.parse(integrity.slice(integrity.indexOf('[')))[0].results.length,0,'Restored relationships are invalid.');
console.log(JSON.stringify({ restoredLocally:true, databaseTables:tables.length, photos:database.hh_photos.length, persistenceDirectory:state }));
