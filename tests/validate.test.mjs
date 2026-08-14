import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { validateSkill } from "../scripts/validate.mjs";

const roots = [];

afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop(), { recursive: true, force: true });
});

function fixtureRoot() {
  const parent = mkdtempSync(join(tmpdir(), "idea-generator-validator-"));
  roots.push(parent);
  return join(parent, "idea-generator");
}

const referenceFiles = [
  "examples.md",
  "generation-rules.md",
  "mutation-rules.md",
  "output-format.md",
];

function writeValidSkill(root) {
  const files = {
    "LICENSE": "MIT License\n",
    "README.md": "# Idea Generator\n",
    "SKILL.md": "---\nname: idea-generator\ndescription: Test fixture.\nlicense: MIT\n---\n# Skill\n",
    "agents/openai.yaml": "interface:\n  display_name: Idea Generator\n",
    "assets/icon.svg": "<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>\n",
    "examples/high.md": "# High mutation example\n\n- Mutation: High / 80\n\n## Idea 1\n\n### DNA\n",
    "examples/low.md": "# Low mutation example\n\n- Mutation: Low / 20\n\n## Idea 1\n\n### DNA\n",
    "examples/medium.md": "# Medium mutation example\n\n- Mutation: Medium / 50\n\n## Idea 1\n\n### DNA\n",
    "references/examples.md": "# Examples\n",
    "references/generation-rules.md": "# Generation rules\n",
    "references/mutation-rules.md": "# Mutation rules\n",
    "references/output-format.md": "# Output format\n",
  };
  for (const [relative, contents] of Object.entries(files)) {
    const destination = join(root, relative);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, contents);
  }
  return root;
}

test("accepts a complete installable idea-generator directory", () => {
  const root = writeValidSkill(fixtureRoot());
  assert.deepEqual(validateSkill(root, { mode: "package" }), []);
});

test("rejects malformed YAML frontmatter", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "SKILL.md"), "---\nname: [broken\n---\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /invalid YAML frontmatter/i);
});

for (const [label, original, replacement, diagnostic] of [
  ["wrong Skill name", "name: idea-generator", "name: other-skill", /name must equal idea-generator/i],
  ["empty description", "description: Test fixture.", "description: \" \"", /description must be non-empty/i],
  ["wrong license", "license: MIT", "license: Apache-2.0", /license must equal MIT/i],
]) {
  test(`rejects ${label}`, () => {
    const root = writeValidSkill(fixtureRoot());
    const skillPath = join(root, "SKILL.md");
    writeFileSync(skillPath, readFileSync(skillPath, "utf8").replace(original, replacement));
    assert.match(validateSkill(root, { mode: "package" }).join("\n"), diagnostic);
  });
}

test("does not require legacy SKILL.md interface metadata", () => {
  const root = writeValidSkill(fixtureRoot());
  const skillPath = join(root, "SKILL.md");
  writeFileSync(
    skillPath,
    readFileSync(skillPath, "utf8").replace(
      "license: MIT",
      "license: MIT\nmetadata:\n  author: Untrusted Legacy Value\n  version: \"0.0.0\"",
    ),
  );
  assert.deepEqual(validateSkill(root, { mode: "package" }), []);
});

test("rejects descriptions longer than 1024 characters", () => {
  const root = writeValidSkill(fixtureRoot());
  const skillPath = join(root, "SKILL.md");
  writeFileSync(skillPath, readFileSync(skillPath, "utf8").replace("Test fixture.", "x".repeat(1025)));
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /description must be at most 1024/i);
});

test("rejects a missing required release file", () => {
  const root = writeValidSkill(fixtureRoot());
  rmSync(join(root, "LICENSE"));
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /missing required file: LICENSE/i);
});

test("rejects an unexpected package file", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "notes.txt"), "not releasable\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /unexpected package file: notes\.txt/i);
});

test("rejects an example without result-level DNA", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "examples", "low.md"), "# Low mutation example\n\n- Mutation: Low / 20\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /examples\/low\.md must contain result-level DNA/i);
});

test("rejects an example whose mutation label and score do not match its file", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "examples", "medium.md"), "# Medium mutation example\n\n- Mutation: High / 80\n\n## Idea 1\n\n### DNA\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /examples\/medium\.md must declare Medium \/ 50/i);
});

for (const [label, target] of [
  ["Windows absolute", "C:\\outside.md"],
  ["backslash UNC", "\\\\server\\share\\file.md"],
  ["forward-slash UNC", "//server/share/file.md"],
]) {
  test(`rejects ${label} Markdown targets`, () => {
    const root = writeValidSkill(fixtureRoot());
    writeFileSync(join(root, "README.md"), `# Test\n\n[unsafe](${target})\n`);
    assert.match(validateSkill(root, { mode: "package" }).join("\n"), /absolute Markdown target/i);
  });
}

test("rejects links that escape the Skill root", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "README.md"), "# Test\n\n[escape](../outside.md)\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /outside the Skill root/i);
});

test("rejects allowlisted paths reached through a directory junction", () => {
  const root = writeValidSkill(fixtureRoot());
  const external = join(dirname(root), "external-references");
  mkdirSync(external);
  for (const filename of referenceFiles) writeFileSync(join(external, filename), `# ${filename}\n`);
  rmSync(join(root, "references"), { recursive: true });
  symlinkSync(external, join(root, "references"), "junction");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /symbolic link|junction/i);
});

test("does not read a SKILL.md file symlink target", () => {
  const root = writeValidSkill(fixtureRoot());
  const externalSkill = join(dirname(root), "external-SKILL.md");
  writeFileSync(externalSkill, "---\nname: [broken\n---\n");
  rmSync(join(root, "SKILL.md"));
  symlinkSync(externalSkill, join(root, "SKILL.md"), "file");
  const diagnostics = validateSkill(root, { mode: "package" }).join("\n");
  assert.match(diagnostics, /symbolic link|junction/i);
  assert.doesNotMatch(diagnostics, /invalid YAML frontmatter/i);
});

test("rejects secret-shaped content in an allowed file", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "README.md"), "-----BEGIN " + "PRIVATE KEY-----\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /potential secret/i);
});

test("continues secret scanning after a broken Skill link", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(
    join(root, "README.md"),
    "[broken](references/missing.md)\n" + "-----BEGIN " + "PRIVATE KEY-----\n",
  );
  const diagnostics = validateSkill(root, { mode: "package" }).join("\n");
  assert.match(diagnostics, /broken Markdown link/i);
  assert.match(diagnostics, /potential secret/i);
});

for (const [label, content] of [
  ["common token prefix", "sk-" + "A".repeat(12)],
  ["secret-like assignment", "API_KEY=" + "abcd1234"],
  ["environment-file name", "Copy .env.example"],
  ["Windows user-profile path", "C:" + "\\Users\\alice\\secret.txt"],
  ["Unix home path", "/home/" + "alice/.ssh/id_rsa"],
  ["UNC path", "\\\\" + "server\\share\\secret.txt"],
]) {
  test(`rejects ${label} secret-shaped content`, () => {
    const root = writeValidSkill(fixtureRoot());
    writeFileSync(join(root, "README.md"), content + "\n");
    assert.match(validateSkill(root, { mode: "package" }).join("\n"), /potential secret/i);
  });
}

test("source mode permits development files while package mode rejects them", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n");
  mkdirSync(join(root, "scripts"));
  writeFileSync(join(root, "scripts", "safe.mjs"), "export const ok = true;\n");
  assert.deepEqual(validateSkill(root, { mode: "source" }), []);
  const diagnostics = validateSkill(root, { mode: "package" }).join("\n");
  assert.match(diagnostics, /unexpected package file: CHANGELOG\.md/i);
  assert.match(diagnostics, /unexpected package file: scripts\/safe\.mjs/i);
});

test("source mode excludes repository development trees while package mode rejects them", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n");
  for (const directory of [".git", "node_modules", "dist"]) {
    const external = join(dirname(root), `external-${directory.replace(/[^a-z]+/gi, "")}`);
    mkdirSync(external);
    writeFileSync(join(external, "payload.txt"), "development-only\n");
    symlinkSync(external, join(root, directory), "junction");
  }
  assert.deepEqual(validateSkill(root, { mode: "source" }), []);
  const diagnostics = validateSkill(root, { mode: "package" }).join("\n");
  assert.match(diagnostics, /unexpected package entry: (?:\.git|node_modules|dist)|symbolic link|junction/i);
});

test("rejects Markdown reference definitions outside the Skill root", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "README.md"), "[outside]: ../outside.md\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /outside the Skill root/i);
});

test("rejects absolute Markdown reference definitions", () => {
  const root = writeValidSkill(fixtureRoot());
  writeFileSync(join(root, "README.md"), "[outside]: //server/share/file.md\n");
  assert.match(validateSkill(root, { mode: "package" }).join("\n"), /absolute Markdown target/i);
});
