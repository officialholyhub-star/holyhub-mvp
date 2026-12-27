// Runs real React components against mocked auth/navigation; never writes live users.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const directory = process.env.HOLYHUB_BROWSER_TOOLS_DIR || '/tmp/holyhub-onboarding-tools';
const require = createRequire(path.join(directory, 'package.json'));
const { build } = require('esbuild');
const { chromium } = require('playwright');
const output = path.join(directory, 'results');
mkdirSync(output, { recursive: true });
const result = await build({
  stdin: { contents: `import React from 'react'; import { createRoot } from 'react-dom/client'; import { CustomerOnboarding } from './components/customer-onboarding'; window.render = () => { window.reactRoot ||= createRoot(document.getElementById('root')); window.reactRoot.render(<CustomerOnboarding />); }; window.render();`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, jsx: 'automatic', nodePaths: [path.join(process.cwd(), 'node_modules')],
  plugins: [{ name: 'fixture', setup(api) {
    api.onResolve({ filter: /^next\/|^@\/app\/auth\/actions$/ }, args => ({ path: args.path, namespace: 'mock' }));
    api.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ resolveDir: process.cwd(), loader: 'jsx', contents: args.path === 'next/link' ? `import React from 'react'; export default function Link(props) { return <a {...props} />; }` : args.path === 'next/navigation' ? `export const usePathname = () => '/account'; const router = { push(url) { window.destination = url; }, replace(url) { window.destination = url; }, refresh() {} }; export const useRouter = () => router;` : `export async function signup(data) { window.submitted = Object.fromEntries(data); return window.signupResult || { next: '/account', userId: 'new-user' }; }` }));
    api.onResolve({ filter: /^@\// }, args => ({ path: path.resolve(`${args.path.slice(2)}.tsx`).replace(/\.tsx$/, args.path.startsWith('@/lib/') ? '.ts' : '.tsx') }));
    api.onLoad({ filter: /\.module\.css$/ }, args => ({ contents: `export default ${JSON.stringify(Object.fromEntries([...readFileSync(args.path, 'utf8').matchAll(/\.([a-zA-Z][\w-]*)/g)].map(match => [match[1], match[1]])))}`, loader: 'js' }));
  } }],
});
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  await page.route('http://holyhub.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body><div id="root"></div></body></html>' }));
  await page.goto('http://holyhub.test');
  await page.addScriptTag({ content: result.outputFiles[0].text });
  await page.getByRole('heading', { name: 'HolyHub is for adults' }).waitFor();
  assert.equal(await page.getByRole('radiogroup').count(), 0);
  assert.equal(await page.locator('input[name="email"]').count(), 0);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('heading', { name: 'HolyHub is for adults' }).waitFor();
  await page.getByRole('checkbox', { name: 'I confirm I am aged 18 or over.' }).check();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('heading', { name: 'Create your HolyHub account' }).waitFor();
  assert.equal(await page.getByRole('radiogroup').count(), 0);
  await page.getByLabel('Name', { exact: true }).fill('Alex');
  await page.getByLabel('Email', { exact: true }).fill('alex@example.test');
  await page.getByLabel('Password', { exact: true }).fill('abcdefghijkl');
  await page.getByLabel('Confirm password', { exact: true }).fill('abcdefghijkl');
  await page.getByLabel('I agree to').check();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.waitForFunction(() => window.submitted);
  assert.equal(await page.evaluate(() => window.submitted.age_18_plus_confirmed), 'on');
  assert.equal(await page.evaluate(() => 'faith' in window.submitted), false);
  console.log('PASS unchecked age gate blocks signup and faith UI; explicit declaration reaches signup without faith data');
} finally { await browser.close(); }
