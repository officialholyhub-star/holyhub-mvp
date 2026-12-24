import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launchErrors } from '../scripts/check-launch.mjs';
test('release gate rejects missing evidence, truthy strings, missing reviewers and duplicate checks',async()=>{
  const document=JSON.parse(await readFile(new URL('../launch-readiness.json',import.meta.url),'utf8'));
  assert.equal(launchErrors(document).length,6);
  const fixture=structuredClone(document);
  for(const check of fixture.checks){check.complete=true;check.evidence='Isolated unit-test evidence only, never a real launch attestation.';check.reviewer='unit test';}
  assert.deepEqual(launchErrors(fixture),[]);
  fixture.checks[0].complete='true';assert(launchErrors(fixture).length);
  fixture.checks[0].complete=true;fixture.checks[0].reviewer='';assert(launchErrors(fixture).length);
  fixture.checks.push(fixture.checks[0]);assert(launchErrors(fixture).length);
  assert(launchErrors(null).length);
});
