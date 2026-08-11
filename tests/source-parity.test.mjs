import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = dirname(testDirectory);
const manifest = JSON.parse(readFileSync(join(testDirectory, "fixtures/source-manifest.json"), "utf8"));

function gitBlobId(bytes) {
  const header = Buffer.from(`blob ${bytes.length}\0`, "utf8");
  return createHash("sha1").update(Buffer.concat([header, bytes])).digest("hex");
}

test("behavior files preserve their frozen source Git blobs", () => {
  for (const [relativePath, expectedBlob] of Object.entries(manifest.gitBlobs)) {
    const bytes = readFileSync(join(repositoryRoot, relativePath));
    assert.equal(gitBlobId(bytes), expectedBlob, relativePath);
  }
});

test("SKILL.md preserves its frozen behavior body", () => {
  const contents = readFileSync(join(repositoryRoot, "SKILL.md"), "utf8");
  const body = contents.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "");
  const bytes = Buffer.from(body, "utf8");
  assert.equal(bytes.length, manifest.skillBody.byteLength);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), manifest.skillBody.sha256);
});
