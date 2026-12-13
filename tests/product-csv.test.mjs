import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { createHash } from 'node:crypto';
import { loadTypescript } from './helpers/load-typescript.mjs';

function load(file, dependencies = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, require: name => {
    if (name in dependencies) return dependencies[name];
    if (name.startsWith('.')) return load(path.resolve(path.dirname(file), `${name}.ts`), dependencies);
    throw new Error(`Unexpected dependency ${name}`);
  }, TextEncoder, URL, console, Error });
  return exports;
}
const { CSV_COLUMNS, LEGACY_CSV_COLUMNS, parseCsv, validateProductCsv } = load('lib/product-csv.ts');
const { buildCsv } = load('lib/fulfilment.ts');
function row(values = {}) {
  const product = { 'Product name': 'Book', Description: 'A lovely book', Price: '12.50', 'Stock quantity': '5', SKU: 'BOOK-1', Category: 'Books', 'Image URL': '', ...values };
  return CSV_COLUMNS.map(column => product[column] ?? '');
}
const csv = rows => buildCsv(CSV_COLUMNS, rows);
function fixture({ existing = [], failAt = -1, loseResponseAt = -1, skuLookupError = false } = {}) {
  const products = new Map(existing.map(product => [product.id, product]));
  const calls = []; let failures = 0; let lostResponses = 0;
  const supabase = { from(table) {
    let owner; let productId; let begin = 0; let end = 999;
    const query = {
      select() { return query; }, eq(key, value) { if (key === 'id') productId = value; else { assert.equal(key, table === 'products' ? 'lister_user_id' : 'user_id'); owner = value; } return query; },
      not() { return query; }, order() { return query; }, range(a, b) { begin = a; end = b; return query; },
      maybeSingle: async () => ({ data: table === 'products' ? products.get(productId) ?? null : owner === '11111111-1111-4111-8111-111111111111' ? { user_id: owner } : null, error: null }),
      then(resolve, reject) { assert.equal(owner, '11111111-1111-4111-8111-111111111111'); return Promise.resolve({ data: [...products.values()].filter(product => product.lister_user_id === owner && product.sku).slice(begin, end + 1), error: skuLookupError ? { code: '42501', message: 'internal schema detail' } : null }).then(resolve, reject); },
    }; return query;
  }, storage: { from: () => ({ getPublicUrl: path => ({ data: { publicUrl: `/api/private-images/product-images-private/${path}` } }), upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) }, async rpc(name, args) {
    assert.equal(name, 'import_product_csv_row'); calls.push(args);
    assert.ok(!('lister_user_id' in args.p_product));
    assert.ok(!('is_published' in args.p_product));
    if (products.has(args.p_id)) return { data: 'already imported', error: null };
    if (calls.length - 1 === failAt && failures++ === 0) return { data: null, error: { code: 'XX000' } };
    products.set(args.p_id, { id: args.p_id, sku: args.p_product.sku, lister_user_id: '11111111-1111-4111-8111-111111111111' });
    if (calls.length - 1 === loseResponseAt && lostResponses++ === 0) throw new Error('Response lost');
    return { data: 'imported', error: null };
  } };
  const action = load('app/lister/products/bulk/actions.ts', {
    'node:crypto': { createHash }, 'next/cache': { revalidatePath() {} },
    '@/lib/auth/require-user': { requireRole: async role => { assert.equal(role, 'lister'); return { supabase, user: { id: '11111111-1111-4111-8111-111111111111' } }; } },
    '@/lib/product-csv': { validateProductCsv },
    '@/lib/bulk-product-images': loadTypescript('lib/bulk-product-images.ts', {
      './remote-product-image': { RemoteImageError: Error, downloadProductImage: async url => {
        if (url.includes('failed-image')) throw new Error('could not be downloaded.');
        return { bytes: Buffer.from('fixture'), contentType: 'image/jpeg', extension: 'jpg' };
      } },
      './product-images': { ownedProductImagePath: (url, userId) => url.split(`/product-images-private/${userId}/`)[1] ? `${userId}/${url.split(`/product-images-private/${userId}/`)[1]}` : null },
    }),
  }).processProductCsv;
  async function run(text, confirm = false, extras = {}) {
    const data = new FormData(); data.set('csv', text); if (confirm) data.set('confirm', 'yes');
    for (const [key, value] of Object.entries(extras)) data.set(key, value);
    return action({}, data);
  }
  return { run, calls, products };
}
test('five valid rows preview without writes and import only after confirmation', async () => {
  const f = fixture(); const text = csv(Array.from({ length: 5 }, (_, i) => row({ SKU: `BOOK-${i}` })));
  const preview = await f.run(text);
  assert.equal(preview.rows.filter(row => row.product).length, 5); assert.equal(f.calls.length, 0);
  const result = await f.run(text, true);
  assert.equal(result.results.filter(row => row.status === 'imported').length, 5); assert.equal(f.products.size, 5);
});
test('invalid category does not block valid rows', async () => {
  const f = fixture(); const result = await f.run(csv([row(), row({ Category: 'Clothes', SKU: 'BAD' })]), true);
  assert.equal(result.results[0].status, 'imported'); assert.equal(result.results[1].status, 'failed');
  assert.match(result.results[1].message, /Invalid category "Clothes"/);
});
test('malformed price and negative, decimal, exponent or oversized stock are rejected', () => {
  for (const Price of ['£12.50', '1.234', 'NaN', '1e2', '-2', '']) assert.ok(validateProductCsv(csv([row({ Price })]))[0].errors.some(error => error.includes('Price')));
  for (const stock of ['-1', '1.5', '1e2', 'Infinity', '2147483648', '']) assert.ok(validateProductCsv(csv([row({ 'Stock quantity': stock })]))[0].errors.some(error => error.includes('Stock quantity')));
});
test('duplicate SKUs in a file are flagged case-insensitively on every matching row', () => {
  const rows = validateProductCsv(csv([row({ SKU: ' Abc ' }), row({ SKU: 'abc' })]));
  assert.ok(rows.every(row => row.errors.includes('Duplicate SKU in this CSV.')));
});
test('missing required fields are reported together and confirmation writes nothing', async () => {
  const f = fixture();
  const text = csv([row({ 'Product name': '', Description: '', Price: '', 'Stock quantity': '', Category: '' })]);
  const preview = await f.run(text);
  for (const field of ['Product name', 'Description', 'Price', 'Stock quantity', 'Category']) {
    assert.ok(preview.rows[0].errors.some(error => error.includes(field)), field);
  }
  const confirmed = await f.run(text, true);
  assert.equal(confirmed.results[0].status, 'failed');
  assert.equal(f.calls.length, 0);
});
test('malformed rows report column counts and malformed quoting prevents every write', async () => {
  const malformed = buildCsv(CSV_COLUMNS, [['Too few', 'cells']]);
  const validated = validateProductCsv(malformed);
  assert.equal(validated[0].product, null);
  assert.match(validated[0].errors[0], /expected 17, found 2/);
  const f = fixture();
  const result = await f.run(csv([row()]) + '"unclosed', true);
  assert.match(result.error, /unclosed quoted field/);
  assert.equal(f.calls.length, 0);
});
test('existing SKU blocks same lister but another lister can use the same SKU', async () => {
  const f = fixture({ existing: [{ id: 'existing', lister_user_id: '11111111-1111-4111-8111-111111111111', sku: 'book-1' }, { id: 'foreign', lister_user_id: 'lister-b', sku: 'SHARED' }] });
  const state = await f.run(csv([row(), row({ SKU: 'shared' })]));
  assert.ok(state.rows[0].errors.some(error => error.includes('existing products'))); assert.ok(state.rows[1].product);
});
test('Apparel uses all six existing relational sizes and non-Apparel uses product stock', async () => {
  const f = fixture();
  await f.run(csv([row({ Category: 'Apparel', SKU: 'SHIRT', 'Stock quantity': '', 'XS Stock': '0', 'S Stock': '1', 'M Stock': '2', 'L Stock': '3', 'XL Stock': '0', 'XXL Stock': '0' }), row()]), true);
  assert.deepEqual([...f.calls[0].p_sizes], ['XS', 'S', 'M', 'L', 'XL', 'XXL']);
  assert.deepEqual([...f.calls[0].p_stock_quantities], [0, 1, 2, 3, 0, 0]);
  assert.equal(f.calls[1].p_product.stock_quantity, 5); assert.equal(f.calls[1].p_sizes.length, 0);
  assert.ok(validateProductCsv(csv([row({ Category: 'Apparel' })]))[0].errors.some(error => error.includes('Apparel')));
  assert.ok(validateProductCsv(csv([row({ 'M Stock': '2' })]))[0].errors.some(error => error.includes('only available')));
});
test('remote image links become owned gallery URLs rather than product payload URLs', async () => {
  const f = fixture(); const result = await f.run(csv([row({ 'Image 1 URL': 'https://example.com/photo.jpg' })]), true);
  assert.ok(result.rows[0].warnings[0].includes('downloaded')); assert.ok(!('image_url' in f.calls[0].p_product));
  assert.match(f.calls[0].p_images[0], /\/product-images-private\/11111111-1111-4111-8111-111111111111\//);
  for (const image of ['javascript:alert(1)', 'file:///tmp/photo', 'not-a-url']) assert.ok(validateProductCsv(csv([row({ 'Image 1 URL': image })]))[0].errors.some(error => error.includes('Image 1 URL')));
});
test('legacy Image URL headings are accepted as Image 1; new image columns preserve order', () => {
  const oldRow = LEGACY_CSV_COLUMNS.map(column => ({ 'Product name': 'Book', Description: 'Book description', Price: '5', 'Stock quantity': '3', Category: 'Books', 'Image URL': 'https://images.example.com/book.png' })[column] ?? '');
  const result = validateProductCsv(buildCsv(LEGACY_CSV_COLUMNS, [oldRow]));
  assert.equal(result[0].imageUrls[0], 'https://images.example.com/book.png'); assert.ok(result[0].product);
  const links = Array.from({ length: 5 }, (_, i) => `https://images.example.com/${i}.png`);
  const values = Object.fromEntries(links.map((url, i) => [`Image ${i + 1} URL`, url]));
  assert.deepEqual([...validateProductCsv(csv([row(values)]))[0].imageUrls], links);
  assert.ok(!validateProductCsv(csv([row({ 'Image 2 URL': links[1] })]))[0].product);
  assert.ok(!validateProductCsv(csv([row({ 'Image 1 URL': links[0], 'Image 2 URL': links[0] })]))[0].product);
});
test('legacy template Image URL imports into the atomic gallery RPC', async () => {
  const f = fixture();
  const legacy = LEGACY_CSV_COLUMNS.map(column => ({ 'Product name': 'Book', Description: 'Description', Price: '5', 'Stock quantity': '2', Category: 'Books', 'Image URL': 'https://images.example.com/book.jpg' })[column] ?? '');
  const result = await f.run(buildCsv(LEGACY_CSV_COLUMNS, [legacy]), true);
  assert.equal(result.results[0].status, 'imported'); assert.equal(f.calls[0].p_images.length, 1);
  assert.match(f.calls[0].p_images[0], /\/product-images-private\/11111111-1111-4111-8111-111111111111\//);
});
test('one failed remote image row does not block other valid rows', async () => {
  const f = fixture(); const result = await f.run(csv([
    row({ 'Image 1 URL': 'https://images.example.com/failed-image.jpg' }),
    row({ SKU: 'GOOD', 'Image 1 URL': 'https://images.example.com/good.jpg' }),
  ]), true);
  assert.equal(result.results[0].status, 'failed'); assert.match(result.results[0].message, /Image 1 could not be downloaded/);
  assert.equal(result.results[1].status, 'imported'); assert.equal(f.products.size, 1);
});
test('partial failure and lost response retry without duplicating completed rows', async () => {
  for (const config of [{ failAt: 1 }, { loseResponseAt: 1 }]) {
    const f = fixture(config); const text = csv([row(), row({ SKU: 'BOOK-2' }), row({ SKU: 'BOOK-3' })]);
    const first = await f.run(text, true); assert.equal(first.results.filter(row => row.status === 'failed').length, config.failAt === 1 ? 1 : 0);
    const retried = await f.run(text, true); assert.ok(retried.results.every(row => row.status !== 'failed')); assert.equal(f.products.size, 3);
  }
});
test('ownership fields are ignored and database function forces private drafts under existing RLS', async () => {
  const f = fixture(); await f.run(csv([row()]), true, { lister_user_id: 'lister-b', is_published: 'true', review_status: 'approved', product_id: 'foreign' });
  assert.ok([...f.products.values()].every(product => product.lister_user_id === '11111111-1111-4111-8111-111111111111'));
  const sql = fs.readFileSync('supabase/migrations/020_bulk_product_csv.sql', 'utf8');
  assert.match(sql, /security invoker/); assert.match(sql, /p_id, auth.uid\(\)/); assert.match(sql, /null, false/); assert.match(sql, /perform public.save_product_variants/); assert.match(sql, /from public, anon/);
  const policies = fs.readFileSync('supabase/migrations/008_product_review_workflow.sql', 'utf8');
  assert.ok(policies.includes("review_status = 'approved'"));
});
test('CSV handles quoted commas, newlines, escaped quotes and BOM; refuses ambiguous files and limits', () => {
  const text = '\uFEFF' + csv([row({ 'Product name': 'Book, blue', Description: 'Line one\nLine "two"' })]);
  const parsed = validateProductCsv(text); assert.equal(parsed[0].product.name, 'Book, blue'); assert.equal(parsed[0].product.description, 'Line one\nLine "two"');
  assert.throws(() => parseCsv('"unclosed'), /unclosed/);
  assert.throws(() => validateProductCsv('Wrong headings\nrow'), /template/);
  assert.throws(() => validateProductCsv(csv(Array.from({ length: 101 }, () => row()))), /100/);
  assert.throws(() => validateProductCsv('x'.repeat(256 * 1024 + 1)), /256 KB/);
});

test('SKU lookup failure gives normal lister wording and never imports rows', async () => {
  const f = fixture({ skuLookupError: true });
  const result = await f.run(csv([row()]), true);
  assert.equal(result.error, "We couldn't check your existing product SKUs. Please try again.");
  assert.equal(f.calls.length, 0);
  assert.ok(!/migration|schema|database|42501/i.test(result.error));
});
