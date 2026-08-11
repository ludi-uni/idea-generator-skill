# Standalone Idea Generator Skill Design

## Objective

Extract the existing `idea-generator` Agent Skill from the Idea Mutator repository into a small public repository that is the only editable source of truth. Preserve the current idea-generation behavior while adding OSS documentation, validation, packaging, continuous integration, and tag-driven GitHub Releases.

## Confirmed decisions

- Local repository: `D:\0_my_folder\idea_generator_skill`
- GitHub repository: `ludi-uni/idea-generator-skill`
- Repository visibility: public
- License: MIT
- Initial release candidate: `v1.0.0`
- Import strategy: clean initial import rather than filtered monorepo history
- Primary user path: Web Demo, then GUI upload to ChatGPT or Claude.ai
- README language: English primary, with Japanese Quick Start and GUI installation guidance
- Gemini-specific packaging: excluded
- Other hosts: possible when Agent Skills-compatible, but untested and unsupported
- Idea Generator Web and Windows Desktop application code: unchanged

## Source investigation

The committed extraction source is commit `56b1a960581f7329671b714406cfd700c8612a42` on the Idea Mutator branch `codex/idea-generator-sales-funnel`. The Skill is under `products/idea-generator/` and consists of twelve runtime and user-facing files:

- `SKILL.md`
- `LICENSE.txt`
- `README.md`
- `agents/openai.yaml`
- `assets/icon.svg`
- `examples/low.md`
- `examples/medium.md`
- `examples/high.md`
- `references/examples.md`
- `references/generation-rules.md`
- `references/mutation-rules.md`
- `references/output-format.md`

The Skill has no runtime scripts, network dependency, Web dependency, or Desktop dependency. The old repository scripts `build-idea-generator-skill.ps1` and `verify-idea-generator-skill.mjs` are development and distribution tools outside the Skill directory. They are not runtime dependencies and will be replaced by standalone repository tooling.

The source worktree has two uncommitted validation tests: rejecting forward-slash UNC Markdown targets and continuing secret scanning after a broken Skill link. Their behavior must be ported into the standalone test suite before the legacy package tooling is removed.

## Repository structure

```text
idea-generator-skill/
├── SKILL.md
├── README.md
├── LICENSE
├── CHANGELOG.md
├── package.json
├── package-lock.json
├── agents/
│   └── openai.yaml
├── assets/
│   └── icon.svg
├── examples/
│   ├── low.md
│   ├── medium.md
│   └── high.md
├── references/
│   ├── examples.md
│   ├── generation-rules.md
│   ├── mutation-rules.md
│   └── output-format.md
├── scripts/
│   ├── validate.mjs
│   └── package.ps1
├── tests/
│   └── validate.test.mjs
├── docs/superpowers/
│   ├── specs/
│   └── plans/
└── .github/workflows/
    ├── ci.yml
    └── release.yml
```

The repository root is the Skill root. Runtime files remain directly addressable from `SKILL.md`; no monorepo wrapper or package subdirectory is introduced.

## Skill behavior preservation

The following behavior is frozen during extraction:

- request parsing and defaults;
- Idea DNA decomposition;
- heterogeneous parent selection;
- crossover and mutation operators;
- Low, Medium, and High mappings;
- numeric mutation intensity handling;
- hard constraints and locks;
- iterative generation from selected results;
- output headings and compact result-level lineage;
- privacy of candidate pools, private scores, rejected traces, and chain-of-thought.

The committed bodies of `SKILL.md`, all four `references/` files, and all three `examples/` files are imported without generation-logic edits. Permitted changes are limited to MIT metadata, repository-relative documentation, OSS packaging, compatibility wording, and validation requirements. Tests compare the imported behavior-bearing files with the committed source or an explicitly recorded extraction manifest so accidental logic changes are visible.

## Metadata and compatibility

`SKILL.md` keeps the Agent Skills-required `name` and `description`, declares `license: MIT`, and may retain string metadata for author and version where it remains valid under the Agent Skills specification. The Skill name remains `idea-generator`.

`agents/openai.yaml` remains an OpenAI-specific optional interface file. It does not create a second Skill definition. Other hosts may ignore it.

The README documents only verified GUI paths:

1. Try `https://idea.ludi-lab.com/` without installation.
2. Download the versioned ZIP from GitHub Releases.
3. Upload the ZIP through ChatGPT Skills when the account and workspace expose Skill upload.
4. Upload the same ZIP through Claude.ai custom Skills when the plan and code-execution settings support it.

CLI placement for Codex and Claude Code is secondary documentation. Gemini is not listed as supported and receives no platform-specific artifact. Other Agent Skills-compatible hosts are described as potentially compatible, untested, and not guaranteed.

## README design

The README is a portfolio and installation entry point, not an internal development log. Its ordered sections are:

1. Overview and one-sentence differentiation from generic brainstorming
2. Web Demo
3. Japanese Quick Start
4. How It Works
5. GUI Installation for ChatGPT and Claude.ai
6. Usage
7. Mutation Levels
8. Low, Medium, and High comparison examples
9. Compatibility and limitations
10. Repository Structure
11. Development and validation
12. Release process
13. License and provenance

The document avoids universal compatibility claims and exaggerated marketing language. Example outputs are labeled as examples, not deterministic guarantees.

## Validation design

Validation uses Node.js with the built-in test runner and one small YAML parser dependency. No application framework is introduced. `scripts/validate.mjs` performs all of the following:

- require repository files needed for source, documentation, and licensing;
- parse `SKILL.md` frontmatter as YAML;
- validate the Agent Skills naming and required metadata constraints;
- require `name: idea-generator`, a non-empty description, and MIT license metadata;
- validate relative Markdown references and reject paths outside the Skill root, Windows absolute paths, UNC paths using either slash style, missing targets, symlinks, and unsupported filesystem entries;
- scan distributable text files for secret-shaped material, `.env` names, credentials, API-key patterns, private-key headers, and private absolute local paths;
- require the runtime distribution allowlist and reject unexpected release files;
- validate the three examples contain result-level DNA and correspond to Low, Medium, and High;
- report all independent findings in one run where safe, including secret findings after link failures.

`tests/validate.test.mjs` creates temporary fixtures and proves both acceptance and rejection. It includes missing required files, malformed YAML, wrong name, empty description, broken links, Windows absolute links, both UNC forms, symlinks, unexpected files, secret-shaped contents, continued scanning after another failure, and version/package naming errors.

## Packaging design

`scripts/package.ps1` is development-only and works on Windows locally and PowerShell on GitHub-hosted runners. It accepts an explicit semantic version, validates the source, stages a clean `idea-generator/` directory under a unique temporary directory, copies only the distribution allowlist, creates `idea-generator-v<version>.zip`, expands it into a second unique temporary directory, and validates the expanded Skill again.

The ZIP includes:

- `SKILL.md`
- `README.md`
- `LICENSE`
- `agents/openai.yaml`
- `assets/icon.svg`
- `examples/`
- `references/`

It excludes `.github/`, `scripts/`, `tests/`, `docs/`, package-manager files, Git metadata, local configuration, and temporary files.

Temporary cleanup is limited to validated unique directories under the operating system temporary directory. No broad or unresolved recursive target is allowed.

## GitHub Actions

`.github/workflows/ci.yml` runs for pull requests and pushes to `main`. It checks out the repository, installs the pinned Node development dependency, runs the validation tests, validates the source, performs a package dry-run, expands the ZIP, validates it again, and checks the exact archive file list.

`.github/workflows/release.yml` runs for pushed tags matching `v*`. It rejects tags that are not exact Semantic Versioning releases in the form `vMAJOR.MINOR.PATCH`, repeats validation and packaging, derives the version from the tag, and creates a GitHub Release with generated notes and the versioned ZIP attached. It uses only GitHub-provided checkout, runtime setup, `GITHUB_TOKEN`, and the GitHub CLI available on the runner; no external SaaS is introduced.

## Single Source of Truth cleanup

The standalone repository becomes the only editable source after its source and package validation pass. The old Idea Mutator default branch does not currently contain the Skill. The unmerged extraction branch is treated as a migration source, not a second maintained product.

After the standalone repository exists at its real URL:

- preserve the two uncommitted validator-test behaviors in the standalone suite;
- remove `products/idea-generator/` from the old feature branch tip;
- remove its monorepo-only packaging and verifier files and their package scripts;
- remove or replace active planning and product documentation that embeds a maintained Skill copy or proprietary distribution instructions;
- leave a concise pointer to `https://github.com/ludi-uni/idea-generator-skill` where a Skill reference remains useful;
- do not rewrite historical commits.

Historical commits may retain the original files as provenance. No current branch tip intended for future work may contain an editable duplicate.

## Publication workflow and safety gates

The public GitHub repository is created under `ludi-uni`. Work proceeds on `codex/standalone-skill`; no direct push to `main`, merge, or auto-merge is performed. The implementation is pushed as a Draft Pull Request for human review. Repository description and topics are set only after permission and target verification.

Local and Draft PR CI verification are part of the implementation. Publishing `v1.0.0` is a separate human gate after review and merge. The repository will contain the release automation and a locally verified package candidate, but the agent will not claim a live GitHub Release unless the tag is actually pushed and the workflow succeeds.

## Verification order

1. Node validation unit tests, including intentional invalid fixtures
2. Source validation
3. Package dry-run
4. Expanded ZIP validation and exact file-list inspection
5. Agent Skills reference validation when available
6. Secret and private-path scan of source and archive contents
7. Git diff review for Web and Desktop exclusions
8. Draft PR GitHub Actions status

## Acceptance criteria

- The standalone repository root contains `SKILL.md` and every runtime reference.
- Generation behavior remains unchanged apart from MIT and standalone metadata.
- MIT licensing is explicit in both `LICENSE` and Skill metadata.
- README leads with the Web Demo and gives GUI-first ChatGPT and Claude.ai installation guidance.
- Low, Medium, and High examples compare the same input and are labeled as examples.
- Invalid frontmatter, missing files, unsafe links, unexpected distribution files, private paths, and secret-shaped content fail validation.
- Pull requests and `main` pushes run validation and package dry-run.
- Exact `vMAJOR.MINOR.PATCH` tags build `idea-generator-vMAJOR.MINOR.PATCH.zip` and attach it to a GitHub Release.
- The release ZIP contains only installation files and validates after expansion.
- No Idea Generator Web or Windows Desktop application file changes.
- No editable duplicate remains at an active old repository branch tip intended for continued work.
- A Draft Pull Request, rather than a direct default-branch push, is the publication handoff.

## Manual completion gates

- Human review and merge of the Draft Pull Request
- Human creation and push of the first formal `v1.0.0` tag
- Confirmation that the resulting GitHub Release and ZIP download are visible
- Optional GUI installation checks in eligible ChatGPT and Claude.ai accounts
