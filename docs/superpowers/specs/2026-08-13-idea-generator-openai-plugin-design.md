# Idea Generator OpenAI Skills-only Plugin Packaging Design

## Status

Design approved in conversation on 2026-08-13. Implementation is intentionally not described as complete until the implementation and verification gates pass.

## Goal

Add a reproducible OpenAI skills-only Plugin packaging layer to `ludi-uni/idea-generator-skill` while keeping the existing Skill as the only source of Skill behavior and runtime resources.

## Existing repository boundary

The repository root is `D:\0_my_folder\idea_generator_skill`. The existing `SKILL.md`, `references/`, `examples/`, `assets/`, and `agents/openai.yaml` are already used by the standalone Skill package. `scripts/`, `tests/`, `package.json`, `package-lock.json`, `.github/`, and repository documentation are development or release tooling and must remain outside the generated Plugin package.

The existing standalone package allowlist and `scripts/package.ps1` remain the compatibility baseline. No Idea DNA, crossbreeding, mutation, constraint, lock, inheritance, activation, output, or conversation behavior will be changed.

## Packaging architecture

The new `scripts/package-plugin.ps1` will:

1. Resolve the version from `package.json`, or accept a release version only when it exactly matches `package.json`.
2. Invoke the existing standalone packager into a safe temporary directory.
3. Expand the validated standalone archive and use its installable `idea-generator/` tree as the Plugin skill payload.
4. Generate `.codex-plugin/plugin.json` at the Plugin root.
5. Validate the staged Plugin tree and source parity.
6. Create a sorted, fixed-timestamp ZIP with one root directory: `idea-generator-plugin/`.
7. Expand and validate the ZIP before atomically publishing the generated tree and archive under `dist/`.

The successful output is:

```text
dist/
├── idea-generator-plugin/
│   ├── .codex-plugin/plugin.json
│   └── skills/idea-generator/<existing standalone Skill files>
└── idea-generator-plugin-v<package.json version>.zip
```

The Plugin skill payload is derived from the existing standalone package, so its file list and bytes cannot silently diverge from the existing release path.

## Manifest

The generated manifest contains the official minimum identity and skills fields:

```json
{
  "name": "idea-generator",
  "version": "<package.json version>",
  "description": "Generate ideas through decomposition, crossbreeding, and mutation while preserving constraints and locks.",
  "skills": "./skills/"
}
```

It may also include only repository-confirmed metadata: `author.name` and `interface.developerName` as `Ludi Lab`, `repository` as the known GitHub repository, and `license` as `MIT`. It will not invent a support email, legal identity, privacy URL, terms URL, or website. No `mcpServers`, `apps`, `.mcp.json`, `.app.json`, hooks, OAuth, backend, or UI is generated.

## Validation and drift detection

`scripts/validate-plugin.mjs` will validate:

- manifest JSON, required fields, version equality, relative `./skills/` path, and supported metadata shapes;
- exactly one Plugin root with `.codex-plugin/plugin.json` and `skills/idea-generator/`;
- exact source runtime file list and SHA-256 parity against the standalone Skill source;
- required `SKILL.md`, references, examples, assets, and other files in the current standalone allowlist;
- absence of repository metadata, caches, temporary files, secrets, absolute paths, `..` paths, `.mcp.json`, `.app.json`, `apps`, and MCP manifest fields;
- ZIP entry safety, one root directory, and archive/tree parity.

Existing standalone validation, frozen source-parity tests, and standalone packaging tests remain unchanged except for additive workflow/test coverage needed to assert the new CI steps.

## CI and release

Pull-request CI will retain the existing test and standalone validation sequence, then build and validate the Plugin tree, archive, and source parity. The release workflow will retain the existing standalone artifact name and add `idea-generator-plugin-v<version>.zip` to the release after both archives pass validation. The release tag must match `package.json` through the Plugin build gate.

## Documentation and submission fixtures

README will add Agent Skill installation, pre-publication Plugin status, local Plugin build and validation, release/version mapping, and the single-source-of-truth architecture. `docs/plugin-submission-tests.md` will contain five positive and three negative submission test drafts with prompts, activation expectations, behavior, result shape, and fixtures.

## Security and scope

No new network dependency or runtime dependency is added. The build only reads repository files, invokes the existing local packager, creates temporary local staging data, and writes named generated outputs. Existing Desktop/Web/MCP/App/API/database/authentication/billing code is out of scope.

## Completion gates

Completion requires fresh evidence for existing Skill validation/tests, Plugin build, manifest/tree/parity/archive validation, CI-equivalent checks, no behavior-file diff, no secrets in the artifact, and an explicit report of publisher/submission items that remain outside repository automation.
