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
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const css = ['app/globals.css', 'app/visual-polish.css', 'components/customer-onboarding.module.css', 'components/password-input.module.css'].map(file => readFileSync(file, 'utf8')).join('\n');
  await page.route('http://holyhub.test/**', route => route.fulfill({ contentType: 'text/html', body: `<html><head><style>${css}</style></head><body><div id="root"></div></body></html>` }));
  for (const [width, motion, destination] of [[320, 'no-preference', '/marketplace'], [390, 'reduce', '/auth/check-email'], [768, 'no-preference', '/marketplace'], [1440, 'reduce', '/marketplace']]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto('http://holyhub.test');
    await page.addScriptTag({ content: result.outputFiles[0].text });
    await page.getByRole('heading', { name: 'HolyHub is for adults' }).waitFor();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    assert.equal(await page.locator('input[name="email"]').count(), 0);
    await page.getByRole('checkbox', { name: 'I confirm I am aged 18 or over.' }).check();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    const heading = page.getByRole('heading', { name: 'Create your HolyHub account' });
    await heading.waitFor();
    await heading.evaluate(node => { if (document.activeElement !== node) throw new Error('signup heading must receive focus'); });
    assert.equal(await page.getByRole('radiogroup').count(), 0);
    assert.equal(await page.getByRole('button', { name: /Skip|Back/ }).count(), 0);
    assert.equal(await page.getByText('Finish setting up your HolyHub', { exact: false }).count(), 0);
    await page.getByLabel('Name', { exact: true }).fill('Alex');
    await page.getByLabel('Email', { exact: true }).fill('alex@example.test');
    await page.getByLabel('Password', { exact: true }).fill('abcdefghijk');
    assert.equal(await page.locator('#password').evaluate(node => node.validity.tooShort), true);
    await page.getByLabel('Password', { exact: true }).fill('abcdefghijkl');
    await page.getByLabel('Confirm password', { exact: true }).fill('abcdefghijkl');
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    assert.equal(await page.evaluate(() => window.submitted), undefined, 'terms must be acknowledged');
    await page.getByLabel('I agree to').check();
    await page.getByLabel('Yes, I’d like HolyHub').check();
    await page.evaluate(() => { window.signupResult = { error: 'Please try again.' }; });
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), 'Alex');
    assert.equal(await page.getByLabel('Password', { exact: true }).inputValue(), 'abcdefghijkl');
    assert.equal(await page.getByLabel('I agree to').isChecked(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(next => { window.signupResult = { next }; }, destination === '/marketplace' ? '/account' : destination);
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.getByRole('heading', { name: 'Welcome to HolyHub' }).waitFor();
    await page.locator(`[data-celebration=${motion === 'reduce' ? 'reduced' : 'falling'}]`).waitFor();
    assert.equal(await page.locator('.confetti i').count(), motion === 'reduce' ? 0 : 84);
    assert.equal(await page.getByRole('link', { name: 'Continue', exact: true }).getAttribute('href'), destination);
    await page.waitForFunction(next => window.destination === next, destination);
    assert.equal(await page.evaluate(() => window.submitted.age_18_plus_confirmed), 'on');
    assert.equal(await page.evaluate(() => Object.keys(window.submitted).some(key => /faith|interest|marketing|customer_setup/.test(key))), false);
    assert.equal(await page.evaluate(() => sessionStorage.length), 0);
    console.log(`PASS age gate, direct signup, validation, retry, heading focus, layout and welcome at ${width}px (${motion})`);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
