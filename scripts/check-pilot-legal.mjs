// Offline review. Hash the rendered article (UTF-8, no wrapper or final newline).
// This never approves a document or writes an acceptance.
import { createHash } from 'node:crypto';
import { load, render } from '../tests/helpers/render-progress.mjs';

const {approvedListerTerms} = load('lib/lister-terms-approval.ts');
const version = process.argv[2] ?? '';
const environment = { HOLYHUB_BUSINESS_ADDRESS: process.env.HOLYHUB_BUSINESS_ADDRESS };
const legal = load('lib/legal.ts',{}, {process:{env:environment}});
const issues = [];
for (const name of ['privacy','cookies','lister-terms']) {
  const page = load('app/'+name+'/page.tsx',{'@/lib/legal':legal});
  const html = render(page.default());
  const digest = createHash('sha256').update(html).digest('hex');
  console.log('/'+name,digest);
  if (/business address to be added|pre-launch draft|\[insert /i.test(html)) issues.push(name+' still has draft or placeholder text');
  if (name==='lister-terms') {
    if (/uses a slot once it is submitted/i.test(html)) issues.push('Draft submission wording differs from approval-only usage');
    const {LISTER_FEE_NOTICE} = load('lib/lister-fees.ts');
    if (html.includes('£0.20 once') && LISTER_FEE_NOTICE.includes('£0.50 once')) issues.push('Draft extra listing fee differs from the pilot estimate');
    if (html.includes('launch commission is 5%') && LISTER_FEE_NOTICE.includes('Standard commission is 10%')) issues.push('Check standard and founding commission with Alea');
    if (!version || !approvedListerTerms(version,digest,'/lister-terms')) issues.push('No matching approved version, path and rendered Lister Terms digest');
  }
}
if(issues.length) {
  console.error(issues.join('\n'));
  process.exitCode=1;
} else console.log('Technical match only. Verify the signed-off copies and current database record separately.');
