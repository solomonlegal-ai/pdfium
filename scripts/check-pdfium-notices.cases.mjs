import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkPackagedNoticeFiles,
  checkPdfiumNotices,
} from "./check-pdfium-notices.mjs";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

async function fixture(t) {
  const root = await mkdtemp(resolve(tmpdir(), "pdfium-notices-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of [
    "package.json",
    "licenses",
    "LICENSE.md",
    "src/vendor/LAST_RELEASE.txt",
    "src/vendor/pdfium.wasm",
    "dist/pdfium.wasm",
    "dist/third-party-notices",
  ]) {
    await mkdir(resolve(root, file, ".."), { recursive: true });
    await cp(resolve(repositoryRoot, file), resolve(root, file), {
      recursive: true,
    });
  }
  return root;
}

test("accepts the built package with its original wrapper MIT", async (t) => {
  const root = await fixture(t);
  await checkPdfiumNotices(root);
  await checkPackagedNoticeFiles(root);
});

test("refuses an npm files allowlist that drops the notices", async (t) => {
  const root = await fixture(t);
  await writeFile(
    resolve(root, "package.json"),
    JSON.stringify({
      name: "pdfium-notice-fixture",
      version: "1.0.0",
      files: ["dist/*.wasm"],
    }),
  );
  await assert.rejects(checkPackagedNoticeFiles(root), /npm package omits/);
});

for (const file of [
  "PDFium-LICENSE.txt",
  "FreeType-FTL.txt",
  "NOTICE.txt",
  "sources.json",
]) {
  test(`refuses a package missing ${file}`, async (t) => {
    const root = await fixture(t);
    await rm(resolve(root, "dist/third-party-notices", file));
    await assert.rejects(checkPdfiumNotices(root));
  });
}

for (const file of [
  "dist/pdfium.wasm",
  "src/vendor/pdfium.wasm",
  "LICENSE.md",
]) {
  test(`refuses changed binary/license bytes: ${file}`, async (t) => {
    const root = await fixture(t);
    await writeFile(resolve(root, file), "changed");
    await assert.rejects(checkPdfiumNotices(root));
  });
}
