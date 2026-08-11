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
- Committed baseline evaluation: `D:/0_my_folder/idea_mutator/.worktrees/idea-generator-sales-funnel` `docs/idea-generator-skill-evaluation.md` (read-only; per-command `safe.directory`).
- Fresh forward outputs: `forward-high.md`, `forward-medium-lock.md`, and `forward-followup-missing.md` under the Task 7 SDD directory.

### Changed
- Task 7 state/report plus this Task 8 state/report; no Skill behavior files changed.

## Acceptance criteria
- [x] Standalone source and clean release package validate.
- [x] Draft PR CI passes (Draft PR #1 `https://github.com/ludi-uni/idea-generator-skill/pull/1`; hosted run `31478618690` `validate` succeeded for tests, source validation, package dry-run, and archive allowlist verification).
- [ ] Legacy active branch tip no longer maintains a duplicate Skill (Task 8 evidence pending).
- Task 8 owns the CI and legacy-duplication evidence for these two acceptance items.

## Task 8 evidence
- Standalone local verification: direct Node tests 60/60 passed, source validation passed, package dry-run passed, and the dirty-test mapping passed 2/2 (`forward-slash UNC` and `continues secret scanning after a broken Skill link`).
- Legacy cleanup commit: `4850de5` on `codex/idea-generator-sales-funnel`; README pointer and package script removal plus only the planned duplicate Skill, validator/packager/test, evaluation, and sales-funnel plan/spec deletions. Legacy absence search and direct ESLint passed.
- Prescribed legacy `pnpm test`, `pnpm typecheck`, and `pnpm lint` could not reach repository scripts because pnpm attempted `GET https://registry.npmjs.org/pnpm` and failed; direct tsc/vitest hit pre-existing EPERM writes through the worktree `node_modules` junction. These are reported limitations, not scope expansions.
- GitHub publication is partially complete: both feature branches are pushed and Draft PRs are open; no merge, auto-merge, tag, release, deployment, or production write was performed.
- Plane `IDEAGENE-1` was read and kept `In Progress`; one concise blocker/verification comment was posted.
- Remote update: standalone Draft PR #1 is open and hosted `validate` run `31478618690` passed. Legacy Draft PR #3 is open at `https://github.com/ludi-uni/idea_mutator/pull/3`, but its net diff includes unrelated historical Desktop files because the feature branch descends from `ebffbbd`; no history rewrite was performed. Legacy criterion remains pending review.

## Tests
- [x] Forward-test review: all three fresh-context scenarios pass (see report).
- [x] `node --test (Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object FullName)` — 60/60 pass, 0 fail.
- [x] `node scripts/validate.mjs . --mode source` — passed.
- [x] `pwsh -NoProfile -File scripts/package.ps1 -Version 1.0.0` — source validation, staged package validation, expanded package validation, and archive publication passed.
- [x] Final archive expanded under a unique verified temp root; exactly 12 allowlisted files listed; `node scripts/validate.mjs <expanded>/idea-generator --mode package` passed; expanded text secret/private-path scan passed.
- [x] `git diff --check` passed; final `git status --short` contains only this task state/report before commit (generated node_modules/store/dist/temp artifacts removed).
- [x] Web/Desktop exclusion scan: no Web or Desktop repository file appears in the task diff.

## Open questions
- None for automated scope. GUI installation, clean-host Skill discovery, hosted CI rerun, and GitHub Release publication remain human/manual gates and were not claimed.

## Next action
- Re-authenticate GitHub CLI, then push both feature branches, create/inspect Draft PRs and hosted checks, and complete the two pending acceptance items; do not merge, tag, release, or deploy.
