# Idea Generator OpenAI Skills-only Plugin Packaging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a reproducible OpenAI skills-only Plugin build, validation, CI, release, documentation, and submission-fixture layer without changing the existing Idea Generator Skill behavior or standalone artifact.

**Architecture:** The Plugin builder invokes the existing standalone packager, expands its validated installable Skill tree, generates a Plugin manifest, validates source parity, and creates a sorted fixed-timestamp ZIP. A Node tree validator and PowerShell archive validator enforce the manifest, skills-only, security, path, and drift contracts.

**Tech Stack:** Node.js 22+, existing Node test runner, existing `yaml` dependency, PowerShell 7/.NET `System.IO.Compression`, npm/package-lock, GitHub Actions.

## Global Constraints

- Existing Skill is the Single Source of Truth.
- Do not change Idea Generator behavior, including Idea DNA decomposition, crossbreeding, mutation levels, constraint locking, generation inheritance, output format, activation rules, or conversation behavior.
- The Plugin must be skills-only and must not contain MCP/App configuration, OAuth, custom UI, backend, database, API server, or new network dependencies.
- The Plugin manifest version must be resolved from `package.json` and must match any release tag version supplied to the build.
- The Plugin package must exclude repository management files, CI, `.git`, development-only docs, tests, caches, temporary files, secrets, credentials, and local configuration.
- Existing standalone Skill tests, validation, package name, and release artifact name remain compatible.
- Generated `dist/` outputs remain ignored and must not be committed.
- Publisher/legal values not established by the repository are omitted and reported as remaining submission work.

---

## File Map

**Create:**

- `scripts/validate-plugin.mjs` — validate generated Plugin tree, manifest, source parity, forbidden files/fields, and secrets.
- `scripts/validate-plugin-archive.ps1` — validate ZIP path safety, one Plugin root, extraction safety, and expanded-tree validation.
- `scripts/package-plugin.ps1` — resolve version, reuse standalone packaging, generate manifest/tree, produce deterministic ZIP, and validate before publishing outputs.
- `tests/plugin.test.mjs` — focused Plugin build, manifest, tree, parity, deterministic archive, rejection, and security regression tests.
- `docs/plugin-submission-tests.md` — five positive and three negative OpenAI submission test drafts.

**Modify:**

- `scripts/validate.mjs` — derive the Skill metadata version expectation from `package.json` instead of a second hard-coded release source, preserving all existing validation rules.
- `package.json` — add `build:plugin` and `validate:plugin` commands without adding dependencies.
- `README.md` — document Agent Skill installation, Plugin status/install intent, build, validation, release/version mapping, and architecture.
- `.github/workflows/ci.yml` — add PR Plugin build, tree validation, parity, and archive validation steps.
- `.github/workflows/release.yml` — add the Plugin artifact while retaining the existing standalone artifact and publish command compatibility.
- `tests/workflows.test.mjs` — update workflow contract assertions for additive Plugin steps and release artifact.
- `tests/readme.test.mjs` — assert the new required Plugin documentation and pre-publication status.

**Do not modify:** `SKILL.md`, `references/`, `examples/`, `assets/`, `agents/openai.yaml`, existing standalone packaging output contract, or behavior-file hashes.

## Task 1: Make package.json the version authority and define the tree-validator contract

**Files:**

- Create: `tests/plugin.test.mjs`
- Create: `scripts/validate-plugin.mjs`
- Modify: `scripts/validate.mjs:1-131`
- Modify: `package.json:9-13`

**Interfaces:**

- `scripts/validate-plugin.mjs` exports `validatePluginTree(pluginRoot, { sourceRoot })` and returns a sorted array of diagnostic strings; an empty array means valid.
- The CLI accepts `node scripts/validate-plugin.mjs <plugin-root> --source-root <source-root>` and exits nonzero when diagnostics are returned.
- The validator imports the existing `RELEASE_FILES` allowlist from `scripts/validate.mjs`; it does not create a second Skill runtime allowlist.

- [ ] **Step 1: Add failing tree-validation tests.**

  In `tests/plugin.test.mjs`, add helpers to copy the current `RELEASE_FILES` from the repository into a temporary `idea-generator-plugin/skills/idea-generator` tree, write a minimal `.codex-plugin/plugin.json`, and invoke `validatePluginTree`. Add tests named:

  - `accepts a valid skills-only Plugin tree and exact source parity`;
  - `rejects a missing manifest, wrong skills path, and wrong version`;
  - `rejects stale, missing, extra, symlink, and forbidden MCP/App files`;
  - `rejects secrets, absolute paths, UNC paths, and parent traversal in package text`.

  The valid fixture must use the current repository `package.json` version and copy bytes from the source repository; it must not hard-code Skill content.

- [ ] **Step 2: Run the focused tests to confirm RED.**

  Run:

  ```powershell
  node --test tests/plugin.test.mjs
  ```

  Expected: FAIL because `scripts/validate-plugin.mjs` and `validatePluginTree` do not exist yet.

- [ ] **Step 3: Add the package-version helper behavior to existing validation.**

  In `scripts/validate.mjs`, read the repository `package.json` version once from the repository root and replace the literal `1.0.0` comparison with that value. Keep the existing `name`, description length, license, author, Markdown-link, example, secret, and source/package allowlist rules unchanged. Update only the existing version-error assertion in `tests/validate.test.mjs` if its message is now assembled dynamically.

- [ ] **Step 4: Implement `validatePluginTree`.**

  Implement these checks in order:

  ```js
  const expectedFiles = new Set([
    ".codex-plugin/plugin.json",
    ...RELEASE_FILES.map((file) => `skills/idea-generator/${file}`),
  ]);
  ```

  - Require the root basename `idea-generator-plugin`.
  - Enumerate regular files without following symlinks or junctions.
  - Require exactly `.codex-plugin/plugin.json` and `skills/idea-generator/` as Plugin content roots.
  - Parse JSON and require `name === "idea-generator"`, a stable semver string, a nonempty description, and `skills === "./skills/"`.
  - Require manifest version to equal the source `package.json` version.
  - Reject `mcpServers`, `apps`, `hooks`, and any `.mcp.json`, `.app.json`, `apps`, MCP server, Git, cache, temporary, environment, or credential path.
  - Compare the expected and actual relative file sets.
  - Compare SHA-256 hashes for every source runtime file and its packaged counterpart.
  - Scan all packaged text files for the repository’s existing secret/path patterns plus private-key headers, bearer/token prefixes, `.env`, Windows user paths, Unix home paths, and UNC paths.

- [ ] **Step 5: Run the focused tests to confirm GREEN.**

  Run:

  ```powershell
  node --test tests/plugin.test.mjs
  ```

  Expected: all tree-validator tests pass. Record any environment dependency failure separately from code failures.

- [ ] **Step 6: Commit the validator slice.**

  ```powershell
  git add scripts/validate-plugin.mjs scripts/validate.mjs tests/plugin.test.mjs tests/validate.test.mjs package.json
  git commit -m "feat: validate skills-only plugin trees"
  ```

## Task 2: Add safe archive validation and deterministic Plugin building

**Files:**

- Create: `scripts/validate-plugin-archive.ps1`
- Create: `scripts/package-plugin.ps1`
- Modify: `tests/plugin.test.mjs`

**Interfaces:**

- `scripts/validate-plugin-archive.ps1 -ArchivePath <zip> -SourceRoot <root>` validates the archive and its expanded Plugin tree, exiting nonzero on any violation.
- `scripts/package-plugin.ps1 [-Version <semver>] [-OutputDirectory <dir>]` defaults to `package.json` version and `dist`, and writes the generated Plugin directory and `idea-generator-plugin-v<version>.zip`.
- The optional `-Version` is accepted only when it exactly equals `package.json` version.

- [ ] **Step 1: Add failing build and archive tests.**

  Extend `tests/plugin.test.mjs` with PowerShell subprocess tests that assert:

  - the default build creates `dist/idea-generator-plugin/` and `dist/idea-generator-plugin-v<package-version>.zip`;
  - the generated manifest contains the version from `package.json` and no MCP/App fields;
  - the packaged Skill file list and bytes match the existing standalone release allowlist;
  - two builds into separate temporary output directories produce identical Plugin ZIP SHA-256 values;
  - a version mismatch fails before publishing a Plugin artifact;
  - archive validation rejects an extra Plugin root, `..` path, absolute path, `.mcp.json`, `.app.json`, or secret file.

- [ ] **Step 2: Run the focused build tests to confirm RED.**

  Run:

  ```powershell
  node --test tests/plugin.test.mjs
  ```

  Expected: build/archive tests fail because the new PowerShell scripts do not exist.

- [ ] **Step 3: Implement archive entry validation.**

  In `scripts/validate-plugin-archive.ps1`:

  - Open the archive with `System.IO.Compression.ZipFile`.
  - Normalize only forward-slash entry names for inspection.
  - Reject absolute paths, drive-qualified paths, UNC paths, empty components, and any `..` segment.
  - Require every file entry to begin with `idea-generator-plugin/` and require exactly one top-level root.
  - Reject `.git`, `.env`, `node_modules`, cache/temp names, `.mcp.json`, `.app.json`, `apps`, `mcpServers`, and credential-like names.
  - Expand only into a uniquely named OS temp directory after validating all entry names.
  - Invoke `node scripts/validate-plugin.mjs <expanded-root> --source-root <SourceRoot>`.
  - Remove only the validated temp directory in `finally` and preserve the primary failure.

- [ ] **Step 4: Implement deterministic Plugin packaging.**

  In `scripts/package-plugin.ps1`:

  1. Resolve `package.json` and compare the requested/default version.
  2. Invoke the existing `scripts/package.ps1` into a safe temp output directory.
  3. Expand `idea-generator-v<version>.zip` and copy its validated `idea-generator/` directory into `skills/idea-generator/` in a temp Plugin root.
  4. Generate `.codex-plugin/plugin.json` with ordered, known metadata only:

     ```json
     {
       "name": "idea-generator",
       "version": "<package.json version>",
       "description": "Generate ideas through decomposition, crossbreeding, and mutation while preserving constraints and locks.",
       "author": { "name": "Ludi Lab" },
       "repository": "https://github.com/ludi-uni/idea-generator-skill",
       "license": "MIT",
       "skills": "./skills/",
       "interface": {
         "displayName": "Idea Generator",
         "shortDescription": "Crossbreed and mutate concepts into structured ideas.",
         "longDescription": "Generate ideas by decomposing concepts into Idea DNA, crossbreeding and mutating them while preserving explicit constraints and locks.",
         "developerName": "Ludi Lab"
       }
     }
     ```

     Do not add support email, website, privacy, or terms fields.

  5. Run tree validation.
  6. Create a candidate ZIP with `.NET ZipArchive`, sorting file paths ordinally and setting each entry timestamp to `1980-01-01T00:00:00Z`.
  7. Run archive validation against the candidate.
  8. Replace only the exact generated `dist/idea-generator-plugin` directory and `dist/idea-generator-plugin-v<version>.zip` after all validation succeeds.
  9. Clean only named temp directories and candidate files under the OS temp/output directory.

- [ ] **Step 5: Add npm commands.**

  Add these scripts to `package.json` without changing existing commands:

  ```json
  "build:plugin": "pwsh -NoProfile -File scripts/package-plugin.ps1",
  "validate:plugin": "node scripts/validate-plugin.mjs"
  ```

- [ ] **Step 6: Run the focused tests to confirm GREEN.**

  Run:

  ```powershell
  node --test tests/plugin.test.mjs
  ```

  Expected: build, manifest, parity, deterministic ZIP, archive safety, and mismatch tests pass.

- [ ] **Step 7: Commit the build slice.**

  ```powershell
  git add scripts/package-plugin.ps1 scripts/validate-plugin-archive.ps1 tests/plugin.test.mjs package.json
  git commit -m "feat: build deterministic OpenAI plugin package"
  ```

## Task 3: Add documentation and submission fixtures

**Files:**

- Modify: `README.md`
- Create: `docs/plugin-submission-tests.md`
- Modify: `tests/readme.test.mjs`
- Modify: `tests/plugin.test.mjs`

- [ ] **Step 1: Add failing documentation assertions.**

  Extend `tests/readme.test.mjs` to require the exact headings or phrases `Install as Agent Skill`, `Install as OpenAI Plugin`, `Status: Not yet published to the public Plugin Directory`, `Build Plugin Package`, `Validate`, `Release`, `Architecture`, `Single Source of Truth`, `idea-generator-plugin-v`, and `package.json`.

  Add a test in `tests/plugin.test.mjs` that reads `docs/plugin-submission-tests.md`, counts five `Positive Test` cases and three `Negative Test` cases, and checks each case includes `User Prompt`, `Expected Skill Activation`, and `Expected Behavior`.

- [ ] **Step 2: Run the focused documentation tests to confirm RED.**

  Run:

  ```powershell
  node --test tests/readme.test.mjs tests/plugin.test.mjs
  ```

  Expected: the new assertions fail because the documentation sections and fixture document do not exist.

- [ ] **Step 3: Update README without changing existing install claims.**

  Add:

  - `Install as Agent Skill`: the existing release ZIP/Skill installation route;
  - `Install as OpenAI Plugin`: explain that the Plugin ZIP is intended for local testing and future Plugin Directory submission;
  - the exact pre-publication status line;
  - `Build Plugin Package`: `npm run build:plugin` and the output paths;
  - `Validate`: `npm run validate`, `npm test`, `npm run build:plugin`, and `node scripts/validate-plugin.mjs dist/idea-generator-plugin --source-root .`;
  - `Release`: `package.json` version, `v<version>` tag, standalone artifact, and Plugin artifact;
  - `Architecture`: `Source Skill → Plugin packaging → OpenAI skills-only Plugin` and explicit no-duplicate-source policy.

- [ ] **Step 4: Write the submission test drafts.**

  Create `docs/plugin-submission-tests.md` with five positive cases covering:

  1. two unrelated concepts with Medium mutation;
  2. Low mutation with a hard constraint;
  3. High mutation with an explicit locked element;
  4. selecting earlier result numbers for cross-generation inheritance;
  5. a missing reference that requires clarification rather than invention.

  Include three negative cases for generic brainstorming without the Idea Generator method, unrelated factual lookup, and a request to reveal hidden reasoning. Each case must state prompt, expected activation, behavior, result shape, required fixture, and why a negative case should not be handled.

- [ ] **Step 5: Run documentation tests to confirm GREEN.**

  Run:

  ```powershell
  node --test tests/readme.test.mjs tests/plugin.test.mjs
  ```

  Expected: all documentation and fixture tests pass.

- [ ] **Step 6: Commit the documentation slice.**

  ```powershell
  git add README.md docs/plugin-submission-tests.md tests/readme.test.mjs tests/plugin.test.mjs
  git commit -m "docs: document OpenAI plugin distribution"
  ```

## Task 4: Integrate CI and release artifacts without breaking standalone delivery

**Files:**

- Modify: `.github/workflows/ci.yml`
- Modify: `.github/workflows/release.yml`
- Modify: `tests/workflows.test.mjs`

- [ ] **Step 1: Add failing workflow contract assertions.**

  Extend `tests/workflows.test.mjs` to assert:

  - CI retains `npm test`, `npm run validate`, and standalone package verification;
  - CI contains `Build OpenAI Plugin`, `Validate Plugin Tree`, `Validate Plugin Archive`, and `Validate Plugin Source Parity` steps in that order after source validation;
  - release retains the existing standalone `Package release`, allowlist, and publish artifact;
  - release adds `Package Plugin release`, Plugin archive validation, and a second `idea-generator-plugin-$TAG.zip` publish argument;
  - release still uses only the existing pinned setup actions and scoped `GH_TOKEN`.

- [ ] **Step 2: Run workflow tests to confirm RED.**

  Run:

  ```powershell
  node --test tests/workflows.test.mjs
  ```

  Expected: new Plugin workflow assertions fail against the current workflows.

- [ ] **Step 3: Add PR CI Plugin gates.**

  After `Validate source` in `.github/workflows/ci.yml`, add PowerShell steps that run:

  ```powershell
  ./scripts/package-plugin.ps1 -OutputDirectory dist
  node scripts/validate-plugin.mjs dist/idea-generator-plugin --source-root .
  $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
  ./scripts/validate-plugin-archive.ps1 -ArchivePath (Join-Path 'dist' "idea-generator-plugin-v$version.zip") -SourceRoot .
  ```

  The archive path must be assembled from the checked-in `package.json` version rather than a second literal in the workflow. Keep the existing standalone archive allowlist step intact.

- [ ] **Step 4: Add release Plugin packaging and artifact publication.**

  After the existing release tag validation and standalone package/allowlist gates, add the Plugin package and validation using `${{ env.VERSION }}`. Publish both existing `dist/idea-generator-$TAG.zip` and new `dist/idea-generator-plugin-$TAG.zip` in the existing `gh release create` command. Do not change the tag trigger, permissions, action versions, or token scope.

- [ ] **Step 5: Run workflow tests to confirm GREEN.**

  Run:

  ```powershell
  node --test tests/workflows.test.mjs
  ```

  Expected: all existing and new workflow contract tests pass.

- [ ] **Step 6: Commit the CI/release slice.**

  ```powershell
  git add .github/workflows/ci.yml .github/workflows/release.yml tests/workflows.test.mjs
  git commit -m "ci: validate and publish OpenAI plugin artifact"
  ```

## Task 5: Run full verification and review the final diff

**Files:**

- No planned source changes; inspect all changed files and generated outputs.

- [ ] **Step 1: Install the existing locked dependencies.**

  Run:

  ```powershell
  npm ci
  ```

  Use the repository’s existing `package-lock.json`; do not add a dependency or regenerate the lockfile for the Plugin layer.

- [ ] **Step 2: Run the closest checks first.**

  ```powershell
  node --test tests/plugin.test.mjs
  node --test tests/readme.test.mjs tests/workflows.test.mjs
  ```

- [ ] **Step 3: Run existing Skill validation and all tests.**

  ```powershell
  node scripts/validate.mjs . --mode source
  npm test
  ```

  Confirm frozen `tests/source-parity.test.mjs` passes and no behavior file changed.

- [ ] **Step 4: Build and validate the final Plugin artifact.**

  ```powershell
  npm run build:plugin -- -OutputDirectory dist
  node scripts/validate-plugin.mjs dist/idea-generator-plugin --source-root .
  $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
  ./scripts/validate-plugin-archive.ps1 -ArchivePath (Join-Path 'dist' "idea-generator-plugin-v$version.zip") -SourceRoot .
  ```

  Display the generated tree and report Plugin version, included runtime files, excluded development files, ZIP path, and validation result.

- [ ] **Step 5: Run CI-equivalent checks.**

  ```powershell
  npm run validate
  npm test
  npm run build:plugin -- -OutputDirectory dist
  node scripts/validate-plugin.mjs dist/idea-generator-plugin --source-root .
  git diff --check
  ```

- [ ] **Step 6: Review scope, security, and generated output.**

  ```powershell
  git status --short --branch
  git diff --stat main...HEAD
  git diff --name-only main...HEAD
  git diff main...HEAD -- SKILL.md references examples assets agents
  ```

  Confirm behavior files are unchanged, unrelated files are absent, no generated `dist/` artifact is tracked, and no secret/private path appears in the diff or archive.

- [ ] **Step 7: Update the Asana work item with concise evidence and move it to Review.**

  Record only the implementation summary, verification commands/results, artifact name, and remaining human/submission gates on the existing `IDEAGENE-1` task. Keep it separate from public submission, publication, merge, and human Plugin installation acceptance.

- [ ] **Step 8: Commit any final test-only or verification documentation adjustment.**

  ```powershell
  git status --short
  git diff --check
  stage each final task file by explicit path (never use `git add -A` or `git commit -am`)
  git commit -m "test: verify OpenAI plugin distribution"
  ```

  If no final tracked adjustment remains, do not create an empty commit.
