import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { RELEASE_FILES } from "../scripts/validate.mjs";
import { validatePluginTree } from "../scripts/validate-plugin.mjs";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageVersion = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8")).version;
const pluginPackager = join(repositoryRoot, "scripts", "package-plugin.ps1");
const pluginArchiveValidator = join(repositoryRoot, "scripts", "validate-plugin-archive.ps1");
const temporaryRoots = [];
const validInterface = {
  displayName: "Idea Generator",
  shortDescription: "Crossbreed ideas creatively",
  longDescription: "Generate structured ideas.",
  developerName: "Ludi Lab",
  category: "Creativity",
  composerIcon: "./skills/idea-generator/assets/icon.svg",
  logo: "./skills/idea-generator/assets/icon.svg",
};

function createPluginFixture({ manifest = {}, copyRuntime = true } = {}) {
  const parent = mkdtempSync(join(tmpdir(), "idea-generator-plugin-test-"));
  temporaryRoots.push(parent);
  const pluginRoot = join(parent, "idea-generator-plugin");
  const skillRoot = join(pluginRoot, "skills", "idea-generator");
  mkdirSync(join(pluginRoot, ".codex-plugin"), { recursive: true });
  mkdirSync(skillRoot, { recursive: true });

  if (copyRuntime) {
    for (const relativeName of RELEASE_FILES) {
      const destination = join(skillRoot, relativeName);
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(join(repositoryRoot, relativeName), destination);
    }
  }

  writeFileSync(
    join(pluginRoot, ".codex-plugin", "plugin.json"),
    JSON.stringify(
      {
        name: "idea-generator",
        version: packageVersion,
        description: "Generate structured ideas.",
        skills: "./skills/",
        interface: validInterface,
        ...manifest,
      },
      null,
      2,
    ),
  );
  return { parent, pluginRoot, skillRoot };
}

test.afterEach(() => {
  while (temporaryRoots.length > 0) {
    rmSync(temporaryRoots.pop(), { recursive: true, force: true });
  }
});

test("accepts a valid skills-only Plugin tree and exact source parity", () => {
  const { pluginRoot } = createPluginFixture();
  assert.deepEqual(validatePluginTree(pluginRoot, { sourceRoot: repositoryRoot }), []);
});

test("rejects a missing manifest, wrong skills path, and wrong version", () => {
  const missingManifest = createPluginFixture();
  rmSync(join(missingManifest.pluginRoot, ".codex-plugin", "plugin.json"));
  assert.match(validatePluginTree(missingManifest.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /manifest/i);

  const wrongSkillsPath = createPluginFixture({ manifest: { skills: "./other/" } });
  assert.match(validatePluginTree(wrongSkillsPath.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /skills path/i);

  const wrongVersion = createPluginFixture({ manifest: { version: "2.0.0" } });
  assert.match(validatePluginTree(wrongVersion.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /version/i);
});

test("requires valid listing branding metadata and final-directory description length", () => {
  const missingLogo = createPluginFixture({
    manifest: { interface: { ...validInterface, logo: undefined } },
  });
  assert.match(
    validatePluginTree(missingLogo.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"),
    /logo.*required|missing.*logo/i,
  );

  const missingComposerIcon = createPluginFixture({
    manifest: { interface: { ...validInterface, composerIcon: undefined } },
  });
  assert.match(
    validatePluginTree(missingComposerIcon.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"),
    /composerIcon.*required|missing.*composerIcon/i,
  );

  const missingAsset = createPluginFixture({
    manifest: { interface: { ...validInterface, logo: "./missing.svg" } },
  });
  assert.match(
    validatePluginTree(missingAsset.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"),
    /referenced.*image|logo.*exist|missing.*asset/i,
  );

  const tooLong = createPluginFixture({
    manifest: { interface: { ...validInterface, shortDescription: "x".repeat(31) } },
  });
  assert.match(
    validatePluginTree(tooLong.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"),
    /shortDescription.*30|30.*shortDescription/i,
  );
});

test("rejects non-square or undersized referenced SVG assets", () => {
  const tooSmall = createPluginFixture();
  writeFileSync(
    join(tooSmall.skillRoot, "assets", "icon.svg"),
    '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"></svg>\n',
  );
  assert.match(
    validatePluginTree(tooSmall.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"),
    /48|square|dimension/i,
  );

  const nonSquare = createPluginFixture();
  writeFileSync(
    join(nonSquare.skillRoot, "assets", "icon.svg"),
    '<svg width="96" height="48" viewBox="0 0 96 48" xmlns="http://www.w3.org/2000/svg"></svg>\n',
  );
  assert.match(
    validatePluginTree(nonSquare.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"),
    /square|dimension/i,
  );
});

test("rejects stale, missing, extra, symlink, and forbidden MCP/App files", () => {
  const stale = createPluginFixture();
  writeFileSync(join(stale.skillRoot, "SKILL.md"), "stale Skill content\n");
  assert.match(validatePluginTree(stale.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /hash mismatch|parity/i);

  const missing = createPluginFixture();
  rmSync(join(missing.skillRoot, "references", "output-format.md"));
  assert.match(validatePluginTree(missing.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /missing packaged file/i);

  const extra = createPluginFixture();
  writeFileSync(join(extra.skillRoot, "unexpected.txt"), "unexpected\n");
  assert.match(validatePluginTree(extra.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /unexpected plugin file/i);

  const symlink = createPluginFixture();
  const external = join(symlink.parent, "external.txt");
  writeFileSync(external, "external\n");
  symlinkSync(external, join(symlink.skillRoot, "unexpected-link.txt"), "file");
  assert.match(validatePluginTree(symlink.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /symbolic link|junction/i);

  const forbidden = createPluginFixture({ manifest: { mcpServers: {} } });
  writeFileSync(join(forbidden.pluginRoot, ".mcp.json"), "{}\n");
  mkdirSync(join(forbidden.pluginRoot, "apps"));
  assert.match(validatePluginTree(forbidden.pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), /MCP|App|forbidden/i);
});

test("rejects secrets, absolute paths, UNC paths, and parent traversal in package text", async (t) => {
  const cases = [
    ["private key", "-----BEGIN PRIVATE KEY-----\n", /secret/i],
    ["token", `sk-${"A".repeat(12)}\n`, /secret/i],
    ["absolute path", "C:\\Users\\alice\\private.txt\n", /path|secret/i],
    ["UNC path", "\\\\server\\share\\private.txt\n", /path|secret/i],
    ["parent traversal", "See ../outside.md\n", /path|traversal|outside/i],
  ];

  for (const [label, content, diagnostic] of cases) {
    await t.test(label, () => {
      const { pluginRoot, skillRoot } = createPluginFixture();
      writeFileSync(join(skillRoot, "README.md"), content);
      assert.match(validatePluginTree(pluginRoot, { sourceRoot: repositoryRoot }).join("\n"), diagnostic);
    });
  }
});

test("requires the expected Plugin root and Skill tree", () => {
  const { pluginRoot } = createPluginFixture();
  assert.equal(existsSync(join(pluginRoot, ".codex-plugin", "plugin.json")), true);
  assert.equal(existsSync(join(pluginRoot, "skills", "idea-generator", "SKILL.md")), true);
});

function runPowerShell(scriptPath, args = []) {
  return spawnSync(
    "pwsh",
    ["-NoProfile", "-File", scriptPath, ...args],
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

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function expandArchive(zipPath, destination) {
  const result = spawnSync(
    "pwsh",
    ["-NoProfile", "-Command", "Expand-Archive -LiteralPath $env:ARCHIVE_PATH -DestinationPath $env:DESTINATION -Force"],
    {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: { ...process.env, ARCHIVE_PATH: zipPath, DESTINATION: destination },
    },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
}

function createArbitraryArchive(entries) {
  const parent = mkdtempSync(join(tmpdir(), "idea-generator-plugin-archive-test-"));
  temporaryRoots.push(parent);
  const archivePath = join(parent, "fixture.zip");
  const entryList = entries.map(({ name, contents = "fixture\n" }) => `${name}\t${contents}`).join("\n");
  const result = spawnSync(
    "pwsh",
    [
      "-NoProfile",
      "-Command",
      `Add-Type -AssemblyName System.IO.Compression
$archive = [IO.Compression.ZipFile]::Open($env:ARCHIVE_PATH, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($line in ($env:ENTRY_LIST -split [char]10)) {
    if ([string]::IsNullOrEmpty($line)) { continue }
    $parts = $line.Split([char]9, 2)
    $entry = $archive.CreateEntry($parts[0])
    $writer = [IO.StreamWriter]::new($entry.Open())
    try { $writer.Write($parts[1]) } finally { $writer.Dispose() }
  }
} finally { $archive.Dispose() }`,
    ],
    {
      cwd: repositoryRoot,
      encoding: "utf8",
      env: { ...process.env, ARCHIVE_PATH: archivePath, ENTRY_LIST: entryList },
    },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return archivePath;
}

test("builds a Plugin directory and versioned ZIP by default", () => {
  const distRoot = join(repositoryRoot, "dist");
  assert.equal(existsSync(distRoot), false, "default build test requires no pre-existing dist directory");
  try {
    const result = runPowerShell(pluginPackager);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.equal(existsSync(join(distRoot, "idea-generator-plugin")), true);
    assert.equal(existsSync(join(distRoot, `idea-generator-plugin-v${packageVersion}.zip`)), true);
  } finally {
    if (existsSync(distRoot)) rmSync(distRoot, { recursive: true, force: true });
  }
});

test("generates a skills-only manifest and exact Skill payload", () => {
  const parent = mkdtempSync(join(tmpdir(), "idea-generator-plugin-build-test-"));
  temporaryRoots.push(parent);
  const outputDirectory = join(parent, "output");
  const result = runPowerShell(pluginPackager, ["-OutputDirectory", outputDirectory]);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);

  const pluginRoot = join(outputDirectory, "idea-generator-plugin");
  const manifest = JSON.parse(readFileSync(join(pluginRoot, ".codex-plugin", "plugin.json"), "utf8"));
  assert.equal(manifest.version, packageVersion);
  assert.equal(manifest.skills, "./skills/");
  assert.equal(manifest.interface.shortDescription, "Crossbreed ideas creatively");
  assert.equal(manifest.interface.category, "Creativity");
  assert.equal(manifest.interface.composerIcon, "./skills/idea-generator/assets/icon.svg");
  assert.equal(manifest.interface.logo, "./skills/idea-generator/assets/icon.svg");
  assert.equal("mcpServers" in manifest, false);
  assert.equal("apps" in manifest, false);
  assert.equal("hooks" in manifest, false);
  assert.deepEqual(listFiles(join(pluginRoot, "skills", "idea-generator")), RELEASE_FILES);
  for (const relativeName of RELEASE_FILES) {
    assert.equal(
      sha256(join(repositoryRoot, relativeName)),
      sha256(join(pluginRoot, "skills", "idea-generator", relativeName)),
      `source parity failed for ${relativeName}`,
    );
  }
});

test("produces byte-identical Plugin ZIPs for identical inputs", () => {
  const parent = mkdtempSync(join(tmpdir(), "idea-generator-plugin-determinism-test-"));
  temporaryRoots.push(parent);
  const firstOutput = join(parent, "first");
  const secondOutput = join(parent, "second");
  const first = runPowerShell(pluginPackager, ["-OutputDirectory", firstOutput]);
  const second = runPowerShell(pluginPackager, ["-OutputDirectory", secondOutput]);
  assert.equal(first.status, 0, `${first.stdout}\n${first.stderr}`);
  assert.equal(second.status, 0, `${second.stdout}\n${second.stderr}`);
  assert.equal(
    sha256(join(firstOutput, `idea-generator-plugin-v${packageVersion}.zip`)),
    sha256(join(secondOutput, `idea-generator-plugin-v${packageVersion}.zip`)),
  );
});

test("rejects a Plugin version mismatch before creating output", () => {
  const parent = mkdtempSync(join(tmpdir(), "idea-generator-plugin-version-test-"));
  temporaryRoots.push(parent);
  const outputDirectory = join(parent, "output");
  const result = runPowerShell(pluginPackager, ["-Version", "2.0.0", "-OutputDirectory", outputDirectory]);
  assert.notEqual(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(existsSync(outputDirectory), false);
});

test("rejects unsafe Plugin archive entries", async (t) => {
  const cases = [
    ["extra Plugin root", [
      { name: "idea-generator-plugin/.codex-plugin/plugin.json" },
      { name: "other-plugin/file.txt" },
    ], /one Plugin root|top-level root/i],
    ["parent traversal", [{ name: "idea-generator-plugin/../evil.txt" }], /\.\.|parent|path/i],
    ["absolute path", [{ name: "C:/evil.txt" }], /absolute|path/i],
    ["MCP configuration", [{ name: "idea-generator-plugin/.mcp.json" }], /MCP|forbidden/i],
    ["App configuration", [{ name: "idea-generator-plugin/.app.json" }], /App|forbidden/i],
    ["secret file", [{ name: "idea-generator-plugin/secrets.txt" }], /secret|credential/i],
  ];
  for (const [label, entries, diagnostic] of cases) {
    await t.test(label, () => {
      const archivePath = createArbitraryArchive(entries);
      const result = runPowerShell(pluginArchiveValidator, ["-ArchivePath", archivePath, "-SourceRoot", repositoryRoot]);
      assert.notEqual(result.status, 0, `${result.stdout}\n${result.stderr}`);
      assert.match(`${result.stdout}\n${result.stderr}`, diagnostic);
    });
  }
});

test("submission test drafts contain five positive and three negative cases", () => {
  const document = readFileSync(join(repositoryRoot, "docs", "plugin-submission-tests.md"), "utf8");
  const sections = [...document.matchAll(/^### (Positive Test|Negative Test) \d+.*$/gm)];
  assert.equal(sections.filter(([heading]) => heading.startsWith("### Positive Test")).length, 5);
  assert.equal(sections.filter(([heading]) => heading.startsWith("### Negative Test")).length, 3);
  for (let index = 0; index < sections.length; index++) {
    const start = sections[index].index;
    const end = sections[index + 1]?.index ?? document.length;
    const section = document.slice(start, end);
    assert.match(section, /User Prompt:/);
    assert.match(section, /Expected Skill Activation:/);
    assert.match(section, /Expected Behavior:/);
    assert.match(section, /Expected Result Shape:/);
    assert.match(section, /Required Fixture:/);
  }
});
