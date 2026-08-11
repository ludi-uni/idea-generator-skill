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
