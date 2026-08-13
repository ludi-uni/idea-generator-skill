import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import test from "node:test";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageScript = join(repositoryRoot, "scripts", "package.ps1");
const validator = join(repositoryRoot, "scripts", "validate.mjs");
const packageVersion = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8")).version;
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

function removeInjectedCleanupRoots(cleanupLog) {
  if (!existsSync(cleanupLog)) return;
  const paths = readFileSync(cleanupLog, "utf8").trim().split(/\r?\n/).filter(Boolean);
  for (const path of paths) {
    const resolved = resolve(path);
    const name = basename(resolved);
    const isPackagerRoot =
      name.startsWith("idea-generator-package-") || name.startsWith("idea-generator-expand-");
    if (!isPackagerRoot) continue;
    assert.equal(
      resolved.toLowerCase().startsWith(normalizedTempRoot.toLowerCase()),
      true,
      `refusing injected cleanup outside the OS temp directory: ${resolved}`,
    );
    assert.equal(
      isPackagerRoot,
      true,
      `refusing injected cleanup without a packager prefix: ${resolved}`,
    );
    rmSync(resolved, { recursive: true, force: true });
  }
}

function runPackage(version, outputDirectory, { script = packageScript, env = process.env } = {}) {
  return spawnSync(
    "pwsh",
    [
      "-NoProfile",
      "-File",
      script,
      "-Version",
      version,
      "-OutputDirectory",
      outputDirectory,
    ],
    { cwd: repositoryRoot, encoding: "utf8", env },
  );
}

function createPackagerFixture(testRoot) {
  const fixtureRoot = join(testRoot, "fixture");
  const fixtureScript = join(fixtureRoot, "scripts", "package.ps1");
  mkdirSync(dirname(fixtureScript), { recursive: true });
  copyFileSync(packageScript, fixtureScript);

  for (const relativePath of RELEASE_FILES) {
    const destination = join(fixtureRoot, relativePath);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, `${relativePath}\n`);
  }

  writeFileSync(
    join(fixtureRoot, "scripts", "validate.mjs"),
    `if (process.env.IDEA_GENERATOR_TEST_FAIL_EXPANDED === "1" && process.argv[2].includes("idea-generator-expand-")) {
  console.error("controlled expanded validation failure");
  process.exit(42);
}
`,
  );
  return { fixtureRoot, fixtureScript };
}

function runPackageWithCleanupFailure(script, version, outputDirectory, env = process.env) {
  const command = `
function global:Remove-Item {
  [CmdletBinding()]
  param(
    [string]$LiteralPath,
    [switch]$Recurse,
    [switch]$Force
  )
  [IO.File]::AppendAllText($env:IDEA_GENERATOR_TEST_CLEANUP_LOG, "$LiteralPath\n")
  throw "controlled cleanup failure: $LiteralPath"
}
& $env:IDEA_GENERATOR_TEST_PACKAGE_SCRIPT -Version $env:IDEA_GENERATOR_TEST_VERSION -OutputDirectory $env:IDEA_GENERATOR_TEST_OUTPUT
`;
  return spawnSync("pwsh", ["-NoProfile", "-Command", command], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: {
      ...env,
      IDEA_GENERATOR_TEST_PACKAGE_SCRIPT: script,
      IDEA_GENERATOR_TEST_VERSION: version,
      IDEA_GENERATOR_TEST_OUTPUT: outputDirectory,
    },
  });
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

test("rejects non-stable, leading-zero, Unicode-digit, and path-like version strings", async (t) => {
  for (const version of [
    "1",
    "v1.0",
    "1.0.0-beta",
    "01.0.0",
    "1.01.0",
    "1.0.01",
    "١.٠.٠",
    "../1.0.0",
    "1.0.0/evil",
    "1.0.0\\evil",
  ]) {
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

test("accepts the zero stable version", () => {
  const testRoot = createTestRoot();
  try {
    const outputDirectory = join(testRoot, "output");
    const result = runPackage("0.0.0", outputDirectory);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.equal(existsSync(join(outputDirectory, "idea-generator-v0.0.0.zip")), true);
  } finally {
    removeTestRoot(testRoot);
  }
});

test("packages the exact installable allowlist under one idea-generator root", () => {
  const testRoot = createTestRoot();
  try {
    const outputDirectory = join(testRoot, "output");
    mkdirSync(outputDirectory, { recursive: true });
    const zipPath = join(outputDirectory, `idea-generator-v${packageVersion}.zip`);
    writeFileSync(zipPath, "preexisting archive");

    const result = runPackage(packageVersion, outputDirectory);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);

    assert.equal(existsSync(zipPath), true);
    assert.notEqual(readFileSync(zipPath, "utf8"), "preexisting archive");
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

test("preserves a preexisting final archive when expanded candidate validation fails", () => {
  const testRoot = createTestRoot();
  try {
    const { fixtureScript } = createPackagerFixture(testRoot);
    const outputDirectory = join(testRoot, "output");
    mkdirSync(outputDirectory, { recursive: true });
    const zipPath = join(outputDirectory, "idea-generator-v1.0.0.zip");
    writeFileSync(zipPath, "preexisting archive");

    const result = runPackage("1.0.0", outputDirectory, {
      script: fixtureScript,
      env: { ...process.env, IDEA_GENERATOR_TEST_FAIL_EXPANDED: "1" },
    });
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /controlled expanded validation failure/);
    assert.equal(readFileSync(zipPath, "utf8"), "preexisting archive");
    assert.deepEqual(readdirSync(outputDirectory), ["idea-generator-v1.0.0.zip"]);
  } finally {
    removeTestRoot(testRoot);
  }
});

test("attempts both root cleanups and preserves the primary packaging error", () => {
  const testRoot = createTestRoot();
  const cleanupLog = join(testRoot, "cleanup.log");
  try {
    const { fixtureScript } = createPackagerFixture(testRoot);
    const outputDirectory = join(testRoot, "output");
    const result = runPackageWithCleanupFailure(
      fixtureScript,
      "1.0.0",
      outputDirectory,
      {
        ...process.env,
        IDEA_GENERATOR_TEST_FAIL_EXPANDED: "1",
        IDEA_GENERATOR_TEST_CLEANUP_LOG: cleanupLog,
      },
    );

    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /Skill validation failed in package mode/);
    const attempts = readFileSync(cleanupLog, "utf8").trim().split(/\r?\n/);
    assert.equal(attempts.some((path) => basename(path).startsWith("idea-generator-package-")), true);
    assert.equal(attempts.some((path) => basename(path).startsWith("idea-generator-expand-")), true);
  } finally {
    removeInjectedCleanupRoots(cleanupLog);
    removeTestRoot(testRoot);
  }
});

test("reports cleanup failure after successful archive publication", () => {
  const testRoot = createTestRoot();
  const cleanupLog = join(testRoot, "cleanup.log");
  try {
    const { fixtureScript } = createPackagerFixture(testRoot);
    const outputDirectory = join(testRoot, "output");
    const result = runPackageWithCleanupFailure(fixtureScript, "1.0.0", outputDirectory, {
      ...process.env,
      IDEA_GENERATOR_TEST_CLEANUP_LOG: cleanupLog,
    });

    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /Temporary cleanup failed/);
    assert.equal(existsSync(join(outputDirectory, "idea-generator-v1.0.0.zip")), true);
    const attempts = readFileSync(cleanupLog, "utf8").trim().split(/\r?\n/);
    assert.equal(attempts.some((path) => basename(path).startsWith("idea-generator-package-")), true);
    assert.equal(attempts.some((path) => basename(path).startsWith("idea-generator-expand-")), true);
  } finally {
    removeInjectedCleanupRoots(cleanupLog);
    removeTestRoot(testRoot);
  }
});
