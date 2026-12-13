import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
const code = ts.transpileModule(fs.readFileSync("lib/private-images.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exports = {};
vm.runInNewContext(code, { exports });
const { privateImageReference, parsePrivateImageReference } = exports;
const owner = "12345678-1234-1234-1234-123456789abc";
test("private references encode owner and bucket", () => {
  const ref = privateImageReference("product-images-private", owner, "abc.jpg");
  assert.equal(ref, "/api/private-images/product-images-private/" + owner + "/abc.jpg");
  assert.equal(parsePrivateImageReference(ref)?.path, owner + "/abc.jpg");
});
test("reject traversal, invalid bucket, and querystrings", () => {
  for (const url of [
    "/api/private-images/product-images-private/" + owner + "/../file.jpg",
    "/api/private-images/product-images-private/" + owner + "/%2e%2e",
    "/api/private-images/other/" + owner + "/file.jpg",
    "/api/private-images/product-images-private/" + owner + "/file.jpg?token=bad",
    "/api/private-images/product-images-private/" + owner + "/..",
  ]) assert.equal(parsePrivateImageReference(url), null);
  assert.throws(() => privateImageReference("product-images-private", owner, ".."));
});
test("legacy public urls are not private references", () => {
  assert.equal(parsePrivateImageReference("https://example.co/storage/v1/object/public/product-images/a.jpg"), null);
});
