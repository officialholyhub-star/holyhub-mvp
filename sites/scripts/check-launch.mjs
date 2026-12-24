import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const required=['alea-administrator','live-listing','privacy-and-retention','moderation-and-contact','live-backup','monitoring'];
export function launchErrors(document) {
  const failures=[];
  if(document?.scope!=='non-payment-discovery')failures.push('Confirm the non-payment discovery launch scope.');
  if(document?.publicOrigin!=='https://holyhub-marketplace.matthewjeanty6.chatgpt.site')failures.push('Confirm the production origin.');
  for(const id of required){
    const matches=Array.isArray(document?.checks)?document.checks.filter(check=>check.id===id):[];
    if(matches.length!==1){failures.push(`Missing or duplicate launch evidence: ${id}`);continue;}
    const check=matches[0];
    if(check.complete!==true || typeof check.evidence!=='string' || check.evidence.trim().length<20 || typeof check.reviewer!=='string' || !check.reviewer.trim())failures.push(check.label||id);
  }
  return failures;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const failures=launchErrors(JSON.parse(await readFile(new URL('../launch-readiness.json',import.meta.url),'utf8')));
    if(failures.length){console.error('Wider public launch is not cleared:\n'+failures.map(value=>' - '+value).join('\n'));process.exitCode=1;}
    else console.log('All required launch attestations have named reviewers and recorded evidence. This is not an independent legal or provider certification.');
  }catch{console.error('Launch evidence is missing or invalid.');process.exitCode=1;}
}
