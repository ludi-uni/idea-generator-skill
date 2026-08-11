# Standalone Idea Generator Skill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish the existing Idea Generator Agent Skill as a standalone MIT-licensed repository with GUI-first documentation, deterministic validation, clean versioned ZIP packaging, and tag-driven GitHub Releases.

**Architecture:** Keep the repository root as the editable authoring source and preserve the existing `idea-generator` behavior files. A Node.js validator checks the source and strict release staging tree, while a PowerShell packager creates an installable `idea-generator/` directory so the Skill name and distribution directory satisfy the Agent Skills specification. GitHub Actions reuse the same local commands for pull requests, `main`, and release tags.

**Tech Stack:** Markdown, Agent Skills YAML frontmatter, Node.js 22, `yaml` 2.9.0, Node built-in test runner, PowerShell 7, GitHub Actions, GitHub CLI.

## Global Constraints

- Local target remains `D:\0_my_folder\idea_generator_skill`; do not place implementation files in Idea Mutator.
- GitHub target is the public repository `ludi-uni/idea-generator-skill`.
- Preserve Skill name `idea-generator`; the release staging directory must also be named `idea-generator`.
- Preserve the committed generation behavior from Idea Mutator commit `56b1a960581f7329671b714406cfd700c8612a42`.
- Replace the proprietary license with MIT; do not retain proprietary sales terms in active source.
- README is English-first with Japanese Quick Start and GUI upload instructions for ChatGPT and Claude.ai.
- Do not add Gemini-specific files or compatibility claims.
- Other Agent Skills-compatible hosts are untested and not guaranteed.
- Do not change Idea Generator Web or Windows Desktop application code.
- Release ZIP excludes development tooling and contains only the installable Skill.
- Do not push directly to `main`, merge a pull request, enable auto-merge, or publish the formal `v1.0.0` tag.
- Preserve unrelated dirty files in Idea Mutator and the two uncommitted Skill validator test behaviors.

---

## File map

| Path | Responsibility |
| --- | --- |
| `SKILL.md` | Existing Idea Generator activation and generation workflow; MIT metadata only changes behavior-neutral frontmatter. |
| `references/*.md` | Exact generation, mutation, output, and invocation rules imported from the committed source. |
| `examples/*.md` | Exact Low, Medium, and High example outputs imported from the committed source. |
| `agents/openai.yaml` | Optional OpenAI interface metadata; not a second Skill definition. |
| `assets/icon.svg` | Existing Skill icon. |
| `README.md` | OSS overview, Web Demo, bilingual quick start, GUI installation, development, and release guide. |
| `LICENSE` | MIT License. |
| `CHANGELOG.md` | Semantic Versioning history beginning at 1.0.0. |
| `package.json` / `package-lock.json` | Pinned development-only YAML parser and repeatable commands. |
| `scripts/validate.mjs` | Source and strict-package validation with aggregated diagnostics. |
| `scripts/package.ps1` | Safe staging, versioned ZIP generation, expansion, and post-package validation. |
| `tests/validate.test.mjs` | Validator acceptance and rejection tests. |
| `tests/source-parity.test.mjs` | Git-blob provenance checks for unchanged behavior files. |
| `tests/readme.test.mjs` | GUI-first README structure and claim guardrails. |
| `tests/package.test.mjs` | ZIP naming, root directory, allowlist, and invalid-version tests. |
| `tests/workflows.test.mjs` | Structural tests for CI and release workflow YAML. |
| `tests/fixtures/source-manifest.json` | Exact source commit and Git blob IDs for behavior-bearing files. |
| `.github/workflows/ci.yml` | Pull request and `main` validation plus package dry-run. |
| `.github/workflows/release.yml` | Exact SemVer tag validation, packaging, and GitHub Release upload. |
| `.codex/tasks/standalone-idea-generator-skill.md` | Durable task state without secrets, private paths, or raw logs. |

---

### Task 1: Bootstrap the public repository and durable task state

**Files:**
- Create: `.codex/tasks/standalone-idea-generator-skill.md`
- Existing: `docs/superpowers/specs/2026-08-11-standalone-idea-generator-skill-design.md`
- Existing: `docs/superpowers/plans/2026-08-11-standalone-idea-generator-skill.md`

**Interfaces:**
- Consumes: approved design commit and this implementation plan.
- Produces: public remote `origin`, feature branch based on the server-created default branch, and a compact task-state handoff.

- [ ] **Step 1: Create the task-state document**

Use `apply_patch` to create:

```markdown
# Task State

## Objective
- Extract Idea Generator into a standalone MIT-licensed OSS Skill repository.

## Scope

### Included
- Existing Skill behavior, bilingual GUI-first README, validation, packaging, CI, releases, and legacy source cleanup.

### Excluded
- Web application changes, Windows Desktop changes, Gemini packaging, new mutation algorithms, and formal v1.0.0 publication.

## Decisions
- Preserve `idea-generator` as the Skill name and package directory.
- Use the GitHub Release ZIP as the primary GUI installation artifact.
- Plane work item: IDEAGENE-1.

## Files

### Read
- Approved design and implementation plan.

### Changed
- None beyond planning documents.

## Acceptance criteria
- [ ] Standalone source and clean release package validate.
- [ ] Draft PR CI passes.
- [ ] Legacy active branch tip no longer maintains a duplicate Skill.

## Tests
- [ ] Closest Node tests, source validation, package dry-run, archive inspection, and remote CI.

## Open questions
- None.

## Next action
- Bootstrap the public repository without pushing directly to main.
```

- [ ] **Step 2: Confirm GitHub authentication and target absence**

Run:

```powershell
gh auth status
gh repo view ludi-uni/idea-generator-skill
```

Expected: authentication succeeds; repository lookup returns not found. If the repository exists by execution time, stop creation and inspect its owner, visibility, and default branch before proceeding.

- [ ] **Step 3: Create the public repository with a server-side default branch**

Run:

```powershell
gh repo create ludi-uni/idea-generator-skill --public --add-readme --description "An Agent Skill for generating ideas through decomposition, crossbreeding, and mutation."
```

Expected: GitHub creates `main` with its own initial README commit. This is repository initialization, not a local direct push to `main`.

- [ ] **Step 4: Attach the remote and rebase planning commits onto `origin/main`**

Run:

```powershell
git remote add origin https://github.com/ludi-uni/idea-generator-skill.git
git fetch origin main
git rebase --onto origin/main --root codex/standalone-skill
git status --short --branch
```

Expected: `codex/standalone-skill` contains the server README followed by the approved design and plan commits; worktree is clean apart from the new task-state file.

- [ ] **Step 5: Set repository topics after verifying the target**

Run:

```powershell
gh repo edit ludi-uni/idea-generator-skill --add-topic agent-skills --add-topic ai --add-topic brainstorming --add-topic idea-generation --add-topic creativity --add-topic llm
```

Expected: description and six topics appear on the exact public repository.

- [ ] **Step 6: Commit the task state**

```powershell
git add .codex/tasks/standalone-idea-generator-skill.md
git commit -m "chore: initialize standalone skill work"
```

---

### Task 2: Build the validator through failing fixtures

**Files:**
- Create: `package.json`
- Create: `package-lock.json`
- Create: `scripts/validate.mjs`
- Create: `tests/validate.test.mjs`

**Interfaces:**
- Consumes: a path and validation mode `source` or `package`.
- Produces: exported `validateSkill(root, { mode }) -> string[]` and CLI exit code 0 or 1.
- Produces: `npm test` and `npm run validate` commands used by all later tasks and workflows.

- [ ] **Step 1: Add the pinned development package contract**

Use `apply_patch` for `package.json`:

```json
{
  "name": "idea-generator-skill",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22"
  },
  "scripts": {
    "test": "node --test tests/*.test.mjs",
    "validate": "node scripts/validate.mjs . --mode source",
    "package:skill": "pwsh -NoProfile -File scripts/package.ps1"
  },
  "devDependencies": {
    "yaml": "2.9.0"
  }
}
```

Run `npm install --package-lock-only` and inspect that `package-lock.json` resolves exactly `yaml` 2.9.0 with no runtime dependencies.

- [ ] **Step 2: Write the failing validator tests**

Create `tests/validate.test.mjs` with `node:test`, temporary directories, and a `writeValidSkill()` helper. The helper writes the twelve release files and minimal valid contents. Import the not-yet-existing validator:

```javascript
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
    "SKILL.md": "---\nname: idea-generator\ndescription: Test fixture.\nlicense: MIT\nmetadata:\n  author: Ludi Lab\n  version: \"1.0.0\"\n---\n# Skill\n",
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
```

Add one test per observable behavior:

```javascript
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
  ["wrong author", "author: Ludi Lab", "author: Other", /author must equal Ludi Lab/i],
  ["wrong version", "version: \"1.0.0\"", "version: \"2.0.0\"", /version must equal 1\.0\.0/i],
]) {
  test(`rejects ${label}`, () => {
    const root = writeValidSkill(fixtureRoot());
    const skillPath = join(root, "SKILL.md");
    writeFileSync(skillPath, readFileSync(skillPath, "utf8").replace(original, replacement));
    assert.match(validateSkill(root, { mode: "package" }).join("\n"), diagnostic);
  });
}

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
```

- [ ] **Step 3: Run RED and confirm the missing validator failure**

Run:

```powershell
node --test tests/validate.test.mjs
```

Expected: FAIL with module-not-found for `scripts/validate.mjs`. Do not create the validator before observing this failure.

- [ ] **Step 4: Implement the minimal validator**

Create `scripts/validate.mjs` with this exact public constant:

```javascript
export const RELEASE_FILES = Object.freeze([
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
]);
```

Export `validateSkill(skillRoot, { mode = "source" } = {})` as a named function returning the complete deterministic `string[]` diagnostic list. Normalize the supplied root once, enumerate entries without following links, collect file-set diagnostics, parse metadata, validate Markdown targets, and finally run every distributable-text scan even when an earlier independent check failed.

Use `lstatSync` and `readdirSync({ withFileTypes: true })`; never follow a symlink. In `package` mode require the exact sorted `RELEASE_FILES`. In `source` mode require every release file plus `CHANGELOG.md`, permit development files, and scan the distributable `RELEASE_FILES` in their authoring locations. Repository tooling is covered separately by tests, dependency review, and final diff inspection; it is never copied into the release archive.

Extract frontmatter only when `SKILL.md` begins with `---` on the first byte and has a closing delimiter on its own line. Parse with `YAML.parse`. Validate:

```javascript
metadata.name === "idea-generator"
typeof metadata.description === "string" && metadata.description.trim().length > 0
metadata.description.length <= 1024
metadata.license === "MIT"
metadata.metadata?.author === "Ludi Lab"
metadata.metadata?.version === "1.0.0"
```

Treat `idea-generator` as the logical install directory name. Enforce the physical basename only in `package` mode, because the authoring repository and user-selected clone directory may differ.

For Markdown targets, reject before URL handling when a target matches a drive absolute path, `\\server`, `//server`, `/absolute`, or resolves outside the root. Check relative target existence without following it. Scan every eligible text file with named rules for private-key headers, common token prefixes, assignments to secret-like names, `.env` filenames, Windows user-profile paths, Unix home paths, and UNC paths. Build test-only secret strings from fragments so the source test does not flag itself.

Validate the three example contracts by filename: `low.md` declares `Low / 20`, `medium.md` declares `Medium / 50`, and `high.md` declares `High / 80`; each file must contain at least one idea section followed by a result-level `### DNA` section.

CLI behavior:

```text
node scripts/validate.mjs <skill-root> --mode source|package
```

Print every diagnostic to stderr and exit 1; otherwise print one pass summary and exit 0.

- [ ] **Step 5: Run GREEN and refactor only after all cases pass**

Run:

```powershell
node --test tests/validate.test.mjs
```

Expected: all validator tests pass with no warnings.

- [ ] **Step 6: Commit validator tooling**

```powershell
git add package.json package-lock.json scripts/validate.mjs tests/validate.test.mjs
git commit -m "ci: add standalone skill validation"
```

---

### Task 3: Import the frozen Skill and adopt MIT

**Files:**
- Create: `SKILL.md`
- Create: `LICENSE`
- Create: `CHANGELOG.md`
- Create: `agents/openai.yaml`
- Create: `assets/icon.svg`
- Create: `references/examples.md`
- Create: `references/generation-rules.md`
- Create: `references/mutation-rules.md`
- Create: `references/output-format.md`
- Create: `examples/low.md`
- Create: `examples/medium.md`
- Create: `examples/high.md`
- Create: `tests/fixtures/source-manifest.json`
- Create: `tests/source-parity.test.mjs`

**Interfaces:**
- Consumes: committed blobs from `56b1a960581f7329671b714406cfd700c8612a42:products/idea-generator/`.
- Produces: unchanged behavior files and MIT-licensed Skill metadata at repository root.

- [ ] **Step 1: Write the source-parity test and manifest before importing files**

Create `tests/fixtures/source-manifest.json`:

```json
{
  "repository": "ludi-uni/idea_mutator",
  "commit": "56b1a960581f7329671b714406cfd700c8612a42",
  "skillBody": {
    "sha256": "b6a1c20a21eca907180850bba75c4a7fe6181d5e1bdac16c5876bcdd0dfd03e4",
    "byteLength": 2647
  },
  "gitBlobs": {
    "references/examples.md": "5b5fe80ba6e371e1a72588ed0def3ffbc544f963",
    "references/generation-rules.md": "e3eee837e1ee5177e16056a57ed490fbe8d16bdf",
    "references/mutation-rules.md": "619fa064a2729e687be0a29c837e536246cc30c5",
    "references/output-format.md": "ce73a164f0ee47cd92930f2ce6dd214be087ad0b",
    "examples/low.md": "6f40cb1bfc5fe1751322f8739fa953e7ec93c3cf",
    "examples/medium.md": "e69f716372b7a7891f0a2a326b7bbc8d5664900e",
    "examples/high.md": "90c169d00445b646dfcc0e560cfa896bb258feb0",
    "agents/openai.yaml": "dcac18c4794d4b4ef23f35abd232c632ca8e03ab",
    "assets/icon.svg": "f19f1b68e96ba7df24829e7aec93ebd17396a341"
  }
}
```

In `tests/source-parity.test.mjs`, compute the Git blob ID as SHA-1 of `blob ${byteLength}\0${bytes}` and assert every mapped file matches. Add a separate test that strips `SKILL.md` frontmatter, hashes the remaining UTF-8 bytes with SHA-256, and asserts both `skillBody.sha256` and `skillBody.byteLength`. This makes any generation-workflow body change an explicit failing provenance change.

- [ ] **Step 2: Run RED and confirm missing imported files**

```powershell
node --test tests/source-parity.test.mjs
```

Expected: FAIL because the behavior files do not exist.

- [ ] **Step 3: Import committed files using `apply_patch`**

Read each exact source with:

```powershell
$files = @(
  'references/examples.md',
  'references/generation-rules.md',
  'references/mutation-rules.md',
  'references/output-format.md',
  'examples/low.md',
  'examples/medium.md',
  'examples/high.md',
  'agents/openai.yaml',
  'assets/icon.svg'
)
foreach ($file in $files) {
  git -C D:\0_my_folder\idea_mutator show "56b1a960581f7329671b714406cfd700c8612a42:products/idea-generator/$file"
}
```

Use `apply_patch` to create the nine manifest-mapped files byte-for-byte with LF endings. Do not copy the old proprietary `LICENSE.txt` or sales README.

Create `SKILL.md` by preserving the committed Markdown body exactly and using this frontmatter:

```yaml
---
name: idea-generator
description: Use when the user asks for an idea generator, conceptual crossbreeding, mutation, evolution, recombination of existing ideas, or novel concepts derived from unlike sources; also use for follow-ups that evolve, cross, or lock elements of previously generated ideas. Do not trigger for generic brainstorming with no request for this method.
license: MIT
metadata:
  author: Ludi Lab
  version: "1.0.0"
---
```

Update only `agents/openai.yaml` fields that must match the retained Skill name; its existing `$idea-generator` invocation remains valid.

- [ ] **Step 4: Add the MIT License and initial changelog**

Create `LICENSE` with the standard MIT License text, copyright line `Copyright (c) 2026 Ludi Lab`, permission grant, and warranty disclaimer.

Create `CHANGELOG.md`:

```markdown
# Changelog

All notable changes to this project are documented in this file. This project follows Semantic Versioning.

## [1.0.0] - 2026-08-11

- Extracted the existing Idea Generator Agent Skill into a standalone repository.
- Adopted the MIT License.
- Added validation, clean ZIP packaging, and tag-driven GitHub Releases.
```

- [ ] **Step 5: Run parity tests**

```powershell
node --test tests/source-parity.test.mjs
```

Expected: all mapped Git blob IDs and the preserved `SKILL.md` behavior contract pass.

- [ ] **Step 6: Commit the imported Skill**

```powershell
git add SKILL.md LICENSE CHANGELOG.md agents assets examples references tests/fixtures/source-manifest.json tests/source-parity.test.mjs
git commit -m "feat: extract idea generator agent skill"
```

---

### Task 4: Write and test the GUI-first OSS README

**Files:**
- Create: `README.md` replacing the server placeholder
- Create: `tests/readme.test.mjs`

**Interfaces:**
- Consumes: Web Demo URL, GitHub Releases artifact, committed mutation definitions, and verified GUI documentation URLs.
- Produces: English-first README with Japanese Quick Start and no unsupported compatibility promises.

- [ ] **Step 1: Write failing README contract tests**

Create `tests/readme.test.mjs` that reads `README.md` and asserts these ordered headings or phrases:

```javascript
const required = [
  "# Idea Generator",
  "Try the Web Demo",
  "https://idea.ludi-lab.com/",
  "日本語クイックスタート",
  "How It Works",
  "Install in ChatGPT",
  "Install in Claude.ai",
  "Mutation Levels",
  "Low",
  "Medium",
  "High",
  "Compatibility",
  "Repository Structure",
  "Development",
  "Release",
  "MIT License",
];
```

Assert the document links to the official ChatGPT Skills help page, Claude Agent Skills page, and Agent Skills specification. Assert it contains `may work` and `not guaranteed` for other hosts. Assert it does not contain `Gemini`, `works everywhere`, `fully compatible`, `revolutionary`, `next-generation`, or `ultimate` in compatibility or marketing copy.

- [ ] **Step 2: Run RED against the placeholder README**

```powershell
node --test tests/readme.test.mjs
```

Expected: FAIL because the server-created README lacks the required structure.

- [ ] **Step 3: Write the README**

Use the approved section order. Lead with:

```markdown
# Idea Generator

An Agent Skill for generating ideas through decomposition, crossbreeding, and mutation.

[Try the Web Demo](https://idea.ludi-lab.com/) · [Download the latest release](https://github.com/ludi-uni/idea-generator-skill/releases/latest)

Unlike generic brainstorming, Idea Generator first decomposes source concepts into Idea DNA, then applies crossover and mutation while preserving explicit constraints and locks.
```

Include this flow:

```text
Input concepts
    ↓
Idea DNA decomposition
    ↓
Crossbreeding
    ↓
Mutation
    ↓
Diverse candidate ideas
```

In the Japanese Quick Start, give the prompt `電子工作、夏、食べ物。Mutation Highでアイデア生成` and explain that Release ZIP upload is the easiest Skill path.

For ChatGPT, describe the GUI route `Plugins → Skills → Create → Upload from your computer`, with availability and workspace-policy caveats. For Claude.ai, describe ZIP upload through `Settings → Features`, with plan and code-execution caveats. Keep Codex and Claude Code filesystem installation in a secondary subsection. State that other Agent Skills-compatible hosts may work but are untested and not guaranteed.

Mutation wording must match `references/mutation-rules.md`: Low 0–34 with feasibility/usefulness emphasis; Medium 35–69 balanced; High 70–100 with distant contexts, roles, scales, or inversions while retaining constraints.

Label the three files under `examples/` as illustrative outputs, not guaranteed deterministic output.

- [ ] **Step 4: Run README and source validation tests**

```powershell
node --test tests/readme.test.mjs
npm run validate
```

Expected: README tests and source validation pass.

- [ ] **Step 5: Commit documentation**

```powershell
git add README.md tests/readme.test.mjs
git commit -m "docs: add standalone skill documentation"
```

---

### Task 5: Create safe versioned ZIP packaging

**Files:**
- Create: `scripts/package.ps1`
- Create: `tests/package.test.mjs`
- Modify: `package.json`

**Interfaces:**
- Consumes: a stable SemVer triplet such as `-Version 1.0.0` and optional `-OutputDirectory`.
- Produces: a file such as `idea-generator-v1.0.0.zip` containing one `idea-generator/` root and the exact release allowlist.

- [ ] **Step 1: Write failing package tests**

In `tests/package.test.mjs`, spawn `pwsh` with a unique temporary output directory. Add tests that:

- reject `1`, `v1.0`, `1.0.0-beta`, and path-like versions;
- accept `1.0.0` and produce `idea-generator-v1.0.0.zip`;
- expand the ZIP and assert the top-level directory is exactly `idea-generator`;
- recursively compare extracted files with `RELEASE_FILES`;
- run `node scripts/validate.mjs <expanded-root> --mode package` and expect exit 0;
- assert `.github`, `scripts`, `tests`, `docs`, `.codex`, `package.json`, and `package-lock.json` are absent.

- [ ] **Step 2: Run RED**

```powershell
node --test tests/package.test.mjs
```

Expected: FAIL because `scripts/package.ps1` does not exist.

- [ ] **Step 3: Implement `scripts/package.ps1`**

Use this parameter and guard contract:

```powershell
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^\d+\.\d+\.\d+$')]
  [string]$Version,
  [string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
  $OutputDirectory = Join-Path $repositoryRoot 'dist'
}
```

Before every recursive cleanup, resolve the candidate and require both conditions:

```powershell
$resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)
[IO.Path]::GetFileName($resolved).StartsWith('idea-generator-', [StringComparison]::Ordinal)
```

Run source validation first. Create the staging name with `"idea-generator-package-$([guid]::NewGuid())"` under `[IO.Path]::GetTempPath()`, then stage only the twelve `RELEASE_FILES` into its `idea-generator/` child; do not copy wildcards from the repository root. Run package-mode validation on staging, compress the `idea-generator` directory, expand into a second uniquely named `idea-generator-expand-$([guid]::NewGuid())` temporary directory, validate again, and print the final absolute ZIP path. Clean only the two verified temporary roots in `finally`.

Update `package.json`:

```json
"package:skill": "pwsh -NoProfile -File scripts/package.ps1"
```

- [ ] **Step 4: Run GREEN and inspect the archive**

```powershell
node --test tests/package.test.mjs
npm run package:skill -- -Version 1.0.0
```

Expected: tests pass and `dist/idea-generator-v1.0.0.zip` contains exactly the installable allowlist.

- [ ] **Step 5: Commit packaging**

```powershell
git add package.json scripts/package.ps1 tests/package.test.mjs
git commit -m "build: add versioned skill packaging"
```

---

### Task 6: Add tested CI and release workflows

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/workflows/release.yml`
- Create: `tests/workflows.test.mjs`

**Interfaces:**
- Consumes: npm validation/test commands and PowerShell packager.
- Produces: CI on pull requests and `main`; release attachment for exact `vMAJOR.MINOR.PATCH` tags.

- [ ] **Step 1: Write failing workflow tests**

Parse both workflows with `yaml` in `tests/workflows.test.mjs`. Assert:

- CI triggers on `pull_request` and `push.branches: [main]`;
- CI permissions are read-only;
- CI runs `npm ci`, `npm test`, `npm run validate`, and package dry-run;
- both workflows use exactly `actions/checkout@v7` and `actions/setup-node@v6`;
- Release triggers on `push.tags: ["v*"]`;
- Release permissions include only `contents: write` beyond defaults;
- Release has a step that rejects tags not matching `^v\d+\.\d+\.\d+$`;
- Release runs tests and validation before packaging;
- Release invokes the packager with the tag-derived version;
- Release uses `gh release create` with generated notes and the exact ZIP path;
- no third-party release action or external SaaS appears.

- [ ] **Step 2: Run RED**

```powershell
node --test tests/workflows.test.mjs
```

Expected: FAIL because workflow files do not exist.

- [ ] **Step 3: Implement `.github/workflows/ci.yml`**

Use `actions/checkout@v7` and `actions/setup-node@v6`. Configure Node 22 with npm cache, then:

```yaml
- run: npm ci
- run: npm test
- run: npm run validate
- shell: pwsh
  run: ./scripts/package.ps1 -Version 0.0.0 -OutputDirectory dist
```

The package script already expands and revalidates the ZIP. Add this archive file-list assertion step after packaging:

```yaml
- name: Verify archive allowlist
  shell: pwsh
  run: |
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $archive = [IO.Compression.ZipFile]::OpenRead('dist/idea-generator-v0.0.0.zip')
    try {
      $actual = @($archive.Entries | Where-Object { -not $_.FullName.EndsWith('/') } | ForEach-Object FullName | Sort-Object)
      $expected = @(
        'idea-generator/LICENSE',
        'idea-generator/README.md',
        'idea-generator/SKILL.md',
        'idea-generator/agents/openai.yaml',
        'idea-generator/assets/icon.svg',
        'idea-generator/examples/high.md',
        'idea-generator/examples/low.md',
        'idea-generator/examples/medium.md',
        'idea-generator/references/examples.md',
        'idea-generator/references/generation-rules.md',
        'idea-generator/references/mutation-rules.md',
        'idea-generator/references/output-format.md'
      ) | Sort-Object
      if (Compare-Object $expected $actual) { throw 'Archive allowlist mismatch' }
    } finally {
      $archive.Dispose()
    }
```

- [ ] **Step 4: Implement `.github/workflows/release.yml`**

Use the same setup and verification. Derive `TAG=${GITHUB_REF_NAME}` and `VERSION=${TAG#v}` only after exact regex validation. Package with PowerShell and publish:

```bash
gh release create "$TAG" "dist/idea-generator-$TAG.zip" --verify-tag --generate-notes --title "Idea Generator $TAG"
```

Set `GH_TOKEN: ${{ github.token }}` only on the release step. Do not publish on branches or prerelease-shaped tags.

- [ ] **Step 5: Run GREEN and all local checks**

```powershell
node --test tests/workflows.test.mjs
npm test
npm run validate
npm run package:skill -- -Version 1.0.0
```

Expected: all tests, source validation, and packaging pass.

- [ ] **Step 6: Commit workflows**

```powershell
git add .github/workflows/ci.yml .github/workflows/release.yml tests/workflows.test.mjs
git commit -m "ci: validate and publish tagged skill releases"
```

---

### Task 7: Forward-test the Skill and perform final local verification

**Files:**
- Modify: `.codex/tasks/standalone-idea-generator-skill.md`
- Modify only if a tested Skill gap is proven: `SKILL.md` or `references/*.md`

**Interfaces:**
- Consumes: the complete Skill and old baseline evaluation scenarios.
- Produces: fresh behavior evidence without leaking intended answers to evaluation agents.

- [ ] **Step 1: Reconfirm the baseline evidence**

Read committed `docs/idea-generator-skill-evaluation.md` from the old branch. Record in task state that the no-Skill baseline passed high multi-theme and missing-reference clarification, but the medium locked-crossover response omitted compact result-level parent/DNA lineage.

- [ ] **Step 2: Run three fresh-context forward tests with the Skill**

Use fresh agents with minimal prompts and the Skill path, without providing scoring criteria or intended answers:

```text
Use $idea-generator from the supplied Skill directory. 電子工作・夏・食べ物をMutation Highで5案生成してください。
```

```text
Use $idea-generator from the supplied Skill directory. 「高齢者向け服薬通知アプリ」と「植物の水分センサー」を交配し、対象ユーザーは高齢者にロック、Mutation Mediumで3案生成してください。
```

```text
Use $idea-generator from the supplied Skill directory. 3番の対象ユーザーを固定して、もう一世代変異してください。
```

Review only after outputs return. Confirm decomposition/transformation, lock preservation, result-level lineage without hidden reasoning, and concise clarification when prior Idea 3 is unavailable.

- [ ] **Step 3: Apply RED-GREEN only if a real gap appears**

If an output proves a new failure, preserve the failing prompt and output in task state, add the smallest failing contract test, then minimally update the relevant Skill instruction and rerun the same fresh-context scenario. If all scenarios pass, do not change generation instructions.

- [ ] **Step 4: Run complete local verification in order**

```powershell
npm test
npm run validate
npm run package:skill -- -Version 1.0.0
git diff --check
git status --short
```

Expand the final candidate under a unique temporary directory, list every file, rerun package validation, and scan the expanded text. Confirm no Web or Desktop repository file appears in this repository diff.

- [ ] **Step 5: Update task state and commit verified evaluation state**

Record exact commands, pass counts, forward-test verdicts, and any unavailable live GUI checks. Commit only if task state or a tested instruction changed:

```powershell
git add .codex/tasks/standalone-idea-generator-skill.md SKILL.md references
git commit -m "test: verify standalone skill behavior"
```

---

### Task 8: Publish Draft PRs and remove the active legacy duplicate

**Files in standalone repository:**
- Modify: `.codex/tasks/standalone-idea-generator-skill.md`

**Files in Idea Mutator cleanup branch:**
- Modify: `README.md`
- Modify: `package.json`
- Delete: `products/idea-generator/**`
- Delete: `scripts/build-idea-generator-skill.ps1`
- Delete: `scripts/verify-idea-generator-skill.mjs`
- Delete: `tests/idea-generator-skill.test.ts`
- Delete: `docs/idea-generator-skill-evaluation.md`
- Delete: `docs/superpowers/plans/2026-08-11-idea-generator-sales-funnel.md`
- Delete: `docs/superpowers/specs/2026-08-11-idea-generator-sales-funnel-design.md`

**Interfaces:**
- Consumes: verified standalone branch and real public repository URL.
- Produces: standalone Draft PR, clean old branch tip, and old-repository Draft PR containing only the migration pointer as its net functional change.

- [ ] **Step 1: Review standalone scope and secret hygiene before publication**

Run:

```powershell
git status --short --branch
git diff origin/main...HEAD --stat
git diff origin/main...HEAD -- . ':!package-lock.json'
npm test
npm run validate
```

Confirm no secret, credential, raw private path, unrelated file, or formal release tag exists.

- [ ] **Step 2: Push the standalone feature branch and create a Draft PR**

Use `github:yeet` and push only `codex/standalone-skill`. Create a Draft PR titled `Extract Idea Generator as a standalone OSS Skill` with implementation, verification, manual gates, and `IDEAGENE-1` in the body. Never merge or enable auto-merge.

- [ ] **Step 3: Wait for and inspect Draft PR CI**

Use GitHub PR metadata plus `gh pr checks --watch` or bounded check polling. If a check fails, inspect the actual Actions log before changing code. Require all validation and package dry-run checks to pass.

- [ ] **Step 4: Preserve the dirty legacy test intent before cleanup**

Re-read the Idea Mutator worktree diff and confirm the two uncommitted cases exist in standalone `tests/validate.test.mjs` and pass. Record that mapping in task state. Do not stash, reset, or discard unrelated changes.

- [ ] **Step 5: Clean the old feature branch with a net pointer-only result**

In the dedicated `codex/idea-generator-sales-funnel` worktree, use `apply_patch` to remove the Skill source, proprietary license, Skill packager/verifier, its tests, package scripts, and active sales documents introduced by that branch. Update Idea Mutator `README.md` with:

```markdown
## Agent Skill

The standalone Idea Generator Agent Skill is maintained at:

https://github.com/ludi-uni/idea-generator-skill
```

Do not touch Web, Worker, migrations, Desktop, or unrelated dirty files. Historical commits remain unchanged.

- [ ] **Step 6: Verify old-repository cleanup**

Run focused searches proving no current editable Skill source or package script remains, then run Idea Mutator's relevant package checks in repository order:

```powershell
if (Test-Path 'products/idea-generator') { throw 'Legacy Skill directory still exists' }
rg -n "products/idea-generator|verify:skill|package:skill|COMMERCIAL LICENSE" package.json README.md scripts tests docs
pnpm test
pnpm typecheck
pnpm lint
```

Expected: the search returns only the real standalone pointer or historical references intentionally outside the active tree; tests, typecheck, and lint pass. Report any unrelated pre-existing failure without expanding scope.

- [ ] **Step 7: Commit and publish the old-repository cleanup as a Draft PR**

```powershell
git add README.md package.json products/idea-generator scripts/build-idea-generator-skill.ps1 scripts/verify-idea-generator-skill.mjs tests/idea-generator-skill.test.ts docs/idea-generator-skill-evaluation.md docs/superpowers/plans/2026-08-11-idea-generator-sales-funnel.md docs/superpowers/specs/2026-08-11-idea-generator-sales-funnel-design.md
git commit -m "chore: remove duplicated skill source"
```

Push the feature branch, inspect its net diff against the intended base, and create or update a Draft PR. Do not merge.

- [ ] **Step 8: Synchronize Plane to Review fallback**

Post one concise Plane comment with principal files, local commands and results, Draft PR URLs, CI results, and remaining human gates. Because the project has no dedicated Review state, keep `IDEAGENE-1` in the existing `In Progress` state and report that as the documented Review fallback. Never move it to Done automatically.

---

## Final review checklist

- [ ] Every acceptance criterion in the approved design maps to a task above.
- [ ] `SKILL.md` body and mapped behavior files preserve committed generation logic.
- [ ] `license: MIT` and the standard MIT License agree.
- [ ] README prioritizes the Web Demo and GUI upload, with accurate availability caveats.
- [ ] Gemini has no artifact or support claim.
- [ ] Source validator aggregates independent failures and package mode rejects extras.
- [ ] Both UNC variants and continued secret scanning have regression tests.
- [ ] ZIP root is `idea-generator`, file allowlist is exact, and expanded validation passes.
- [ ] CI and release workflows reuse local commands and restrict permissions.
- [ ] No Web or Windows Desktop code changes.
- [ ] Old active branch tip has no editable duplicate; historical provenance remains.
- [ ] Standalone and old-repository work are Draft PRs only.
- [ ] Formal `v1.0.0` tag, merge, live Release, and GUI installation remain human gates.
