// Offline operator tool. No network, database, credentials, files or mail.
import { createHash, randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';

export function prepareLink(kind, email, until = '') {
  email = email.trim().toLowerCase();
  if (!['join','reset'].includes(kind) || email.length > 254 ||
      !/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) throw Error('Check purpose and email');
  if (kind === 'join' ? (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/.test(until) ||
      !(Date.parse(until)>Date.now()) || new Date(until).toISOString() !== until.replace('Z','.000Z')) : until !== '')
    throw Error('Check the approved membership end in UTC');
  const token = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(token).digest('hex');
  return {
    issue: `select private.issue_pilot_link('${digest}','${kind}','${email}',${until ? "'"+until+"'" : 'null'});`,
    revoke: `update private.pilot_links set revoked_at=now(),recipient=null where digest='${digest}' and claimed_at is null and revoked_at is null returning purpose;`,
    link: `https://bright-otter-98fa94.netlify.app/pilot-access#${kind}.${token}`,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.length !== 2)
    throw Error('Use a private interactive terminal without logging, redirection or arguments');
  const io = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const kind = await io.question('Purpose (join or reset)? ');
    const email = await io.question('Verified recipient email? ');
    const end = kind === 'join' ? await io.question('Approved end of membership (YYYY-MM-DDTHH:MM:00Z)? ') : '';
    const {issue,revoke,link} = prepareLink(kind,email,end);
    console.log('Operator only. Review and apply only after approval.\n'+issue);
    console.log('Keep separately to withdraw an unused link. Check exactly one row returns.\n'+revoke);
    if (await io.question('Confirm the approved target, successful issue and private delivery to this same inbox (yes)? ') === 'yes')
      console.log('Send only this link. Clear terminal history and clipboard after delivery.\n'+link);
  } finally { io.close(); }
}
