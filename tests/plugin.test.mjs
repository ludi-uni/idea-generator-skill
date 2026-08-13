import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { RELEASE_FILES } from "../scripts/validate.mjs";
import { validatePluginTree } from "../scripts/validate-plugin.mjs";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageVersion = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8")).version;
const temporaryRoots = [];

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
