import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageScript = join(repositoryRoot, "scripts", "package.ps1");
const validator = join(repositoryRoot, "scripts", "validate.mjs");
const normalizedTempRoot = `${resolve(tmpdir())}${sep}`;

const RELEASE_FILES = [
  "LICENSE",
  "README.md",
  "SKILL.md",
  "agents/openai.yaml",
  "assets/icon.svg",
  "examples/high.md",
  "examples/low.md",
  "examples/medium.md",
  "references/examples.md",
  "references/generation-rules.md",
  "references/mutation-rules.md",
  "references/output-format.md",
].sort();

const EXCLUDED_DEVELOPMENT_PATHS = [
  ".github",
  "scripts",
  "tests",
  "docs",
  ".codex",
  "package.json",
  "package-lock.json",
];

function createTestRoot() {
  return mkdtempSync(join(tmpdir(), "idea-generator-package-test-"));
}

function removeTestRoot(testRoot) {
  const resolved = resolve(testRoot);
  assert.equal(
    resolved.toLowerCase().startsWith(normalizedTempRoot.toLowerCase()),
    true,
    `refusing cleanup outside the OS temp directory: ${resolved}`,
  );
  assert.equal(
    basename(resolved).startsWith("idea-generator-package-test-"),
    true,
    `refusing cleanup without the test prefix: ${resolved}`,
  );
  rmSync(resolved, { recursive: true, force: true });
}

function runPackage(version, outputDirectory) {
  return spawnSync(
    "pwsh",
    [
      "-NoProfile",
      "-File",
      packageScript,
      "-Version",
      version,
      "-OutputDirectory",
      outputDirectory,
    ],
    { cwd: repositoryRoot, encoding: "utf8" },
  );
}

function listFiles(root, current = root) {
  const files = [];
  for (const entry of readdirSync(current, { withFileTypes: true })) {
    const absolute = join(current, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(root, absolute));
    else files.push(relative(root, absolute).split(sep).join("/"));
  }
  return files.sort();
}

test("rejects unstable and path-like version strings", async (t) => {
  for (const version of ["1", "v1.0", "1.0.0-beta", "../1.0.0", "1.0.0/evil", "1.0.0\\evil"]) {
    await t.test(version, () => {
      const testRoot = createTestRoot();
      try {
        const outputDirectory = join(testRoot, "output");
        const result = runPackage(version, outputDirectory);
        assert.notEqual(result.status, 0, `expected ${version} to be rejected`);
        assert.equal(existsSync(outputDirectory), false);
      } finally {
        removeTestRoot(testRoot);
      }
    });
  }
});

test("packages the exact installable allowlist under one idea-generator root", () => {
  const testRoot = createTestRoot();
  try {
    const outputDirectory = join(testRoot, "output");
    const result = runPackage("1.0.0", outputDirectory);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);

    const zipPath = join(outputDirectory, "idea-generator-v1.0.0.zip");
    assert.equal(existsSync(zipPath), true);
    assert.match(result.stdout, new RegExp(zipPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));

    const expanded = join(testRoot, "expanded");
    const expansion = spawnSync(
      "pwsh",
      [
        "-NoProfile",
        "-Command",
        "Expand-Archive -LiteralPath $env:ARCHIVE_PATH -DestinationPath $env:EXPAND_PATH -Force",
      ],
      {
        encoding: "utf8",
        env: { ...process.env, ARCHIVE_PATH: zipPath, EXPAND_PATH: expanded },
      },
    );
    assert.equal(expansion.status, 0, `${expansion.stdout}\n${expansion.stderr}`);
    assert.deepEqual(readdirSync(expanded), ["idea-generator"]);

    const skillRoot = join(expanded, "idea-generator");
    assert.deepEqual(listFiles(skillRoot), RELEASE_FILES);

    const validation = spawnSync(
      process.execPath,
      [validator, skillRoot, "--mode", "package"],
      { cwd: repositoryRoot, encoding: "utf8" },
    );
    assert.equal(validation.status, 0, `${validation.stdout}\n${validation.stderr}`);

    for (const excluded of EXCLUDED_DEVELOPMENT_PATHS) {
      assert.equal(existsSync(join(skillRoot, excluded)), false, `${excluded} must not be packaged`);
    }
  } finally {
    removeTestRoot(testRoot);
  }
});
