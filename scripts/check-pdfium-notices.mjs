import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function checkPdfiumNotices(root = repositoryRoot) {
  const noticeRoot = resolve(root, "licenses/pdfium-7243");
  const manifest = JSON.parse(
    await readFile(resolve(noticeRoot, "sources.json"), "utf8"),
  );
  const release = (
    await readFile(resolve(root, "src/vendor/LAST_RELEASE.txt"), "utf8")
  ).trim();
  if (release !== manifest.engineRelease)
    throw new Error("Reconcile notices for the new PDFium release");
  for (const file of ["src/vendor/pdfium.wasm", "dist/pdfium.wasm"]) {
    if (sha256(await readFile(resolve(root, file))) !== manifest.wasmSha256) {
      throw new Error(
        `Reconcile PDFium build-dependency notices for the new WASM: ${file}`,
      );
    }
  }
  if (
    sha256(await readFile(resolve(root, "LICENSE.md"))) !==
    manifest.wrapperLicenseSha256
  ) {
    throw new Error("PDFium wrapper MIT license is missing or changed");
  }
  for (const entry of manifest.files) {
    for (const directory of [
      noticeRoot,
      resolve(root, "dist/third-party-notices"),
    ]) {
      if (
        sha256(await readFile(resolve(directory, entry.file))) !== entry.sha256
      ) {
        throw new Error(`PDFium notice missing or changed: ${entry.file}`);
      }
    }
  }
  for (const file of ["NOTICE.txt", "sources.json"]) {
    const source = await readFile(resolve(noticeRoot, file));
    const packaged = await readFile(
      resolve(root, "dist/third-party-notices", file),
    );
    if (!source.equals(packaged))
      throw new Error(`Packaged PDFium notice missing or changed: ${file}`);
  }
}

export async function checkPackagedNoticeFiles(root = repositoryRoot) {
  const manifest = JSON.parse(
    await readFile(resolve(root, "licenses/pdfium-7243/sources.json"), "utf8"),
  );
  // Skip lifecycle scripts on this nested dry run so prepack cannot recurse.
  const [pack] = JSON.parse(
    execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: root,
      encoding: "utf8",
    }),
  );
  const paths = new Set(pack.files.map((file) => file.path));
  const required = [
    "LICENSE.md",
    "dist/pdfium.wasm",
    ...[
      ...manifest.files.map((entry) => entry.file),
      "NOTICE.txt",
      "sources.json",
    ].map((file) => `dist/third-party-notices/${file}`),
  ];
  for (const file of required) {
    if (!paths.has(file))
      throw new Error(`npm package omits a required binary/license: ${file}`);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await checkPdfiumNotices();
  await checkPackagedNoticeFiles();
  console.log(
    "Verified PDFium WASM, wrapper MIT and engine/dependency notices in the npm package file list.",
  );
}
