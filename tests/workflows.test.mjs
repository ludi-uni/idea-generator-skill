import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import test from "node:test";

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const workflowRoot = join(repositoryRoot, ".github", "workflows");
const workflowPaths = {
  ci: join(workflowRoot, "ci.yml"),
  release: join(workflowRoot, "release.yml"),
};

const RELEASE_FILES = [
  "idea-generator/LICENSE",
  "idea-generator/README.md",
  "idea-generator/SKILL.md",
  "idea-generator/agents/openai.yaml",
  "idea-generator/assets/icon.svg",
  "idea-generator/examples/high.md",
  "idea-generator/examples/low.md",
  "idea-generator/examples/medium.md",
  "idea-generator/references/examples.md",
  "idea-generator/references/generation-rules.md",
  "idea-generator/references/mutation-rules.md",
  "idea-generator/references/output-format.md",
];

function readWorkflow(name) {
  const path = workflowPaths[name];
  assert.equal(existsSync(path), true, name + " workflow must exist at " + path);
  const text = readFileSync(path, "utf8");
  const workflow = parse(text);
  assert.equal(typeof workflow, "object", name + " workflow must parse as YAML");
  return { text, workflow };
}

function triggerOf(workflow) {
  // YAML 1.1 parsers may expose the unquoted on key as boolean true.
  return workflow.on ?? workflow[true];
}

function stepsOf(workflow, jobName) {
  return workflow.jobs?.[jobName]?.steps ?? [];
}

function namedStep(workflow, jobName, name) {
  const matches = stepsOf(workflow, jobName).filter((step) => step.name === name);
  assert.equal(matches.length, 1, jobName + " must contain exactly one " + name + " step");
  return matches[0];
}

function stepIndex(workflow, jobName, name) {
  const index = stepsOf(workflow, jobName).findIndex((step) => step.name === name);
  assert.ok(index >= 0, jobName + " must contain a " + name + " step");
  return index;
}

function executableLines(step) {
  assert.equal(typeof step.run, "string", (step.name ?? "unnamed") + " must have a run field");
  return step.run
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

function assertExactRun(step, expected) {
  assert.deepEqual(executableLines(step), [expected], step.name + " must run exactly " + expected);
}

function archiveExpectedEntries(step) {
  const lines = executableLines(step);
  const start = lines.indexOf("$expected = @(");
  assert.ok(start >= 0, step.name + " must define a PowerShell $expected array");
  const end = lines.findIndex(
    (line, index) => index > start && /^\)\s*\|\s*Sort-Object$/.test(line),
  );
  assert.ok(end > start, step.name + " must sort its expected archive entries");

  return lines.slice(start + 1, end).map((line) => {
    const match = line.match(/^'([^']+)',?$/);
    assert.ok(match, step.name + " contains a malformed archive entry: " + line);
    return match[1];
  });
}

function assertArchiveContract(step) {
  assert.equal(step.shell, "pwsh", step.name + " must run under PowerShell");
  const lines = executableLines(step);
  assert.ok(
    lines.some((line) => line.includes("[IO.Compression.ZipFile]::OpenRead")),
    step.name + " must open the generated ZIP",
  );
  assert.ok(
    lines.includes("if (Compare-Object $expected $actual) { throw 'Archive allowlist mismatch' }"),
    step.name + " must fail on an archive allowlist mismatch",
  );
  assert.deepEqual(
    archiveExpectedEntries(step).sort(),
    [...RELEASE_FILES].sort(),
    step.name + " must contain exactly the release allowlist",
  );
}

function assertStableTagContract(step) {
  assert.equal(step.shell, "bash", "release tag validation must run under bash");
  const lines = executableLines(step);
  const tagIndex = lines.indexOf('TAG="${GITHUB_REF_NAME}"');
  const guardIndex = lines.findIndex((line) =>
    /^if \[\[ ! "\$TAG" =~ \^v\(0\|\[1-9\]\[0-9\]\*\)\\\.\(0\|\[1-9\]\[0-9\]\*\)\\\.\(0\|\[1-9\]\[0-9\]\*\)\$ \]\]; then$/.test(
      line,
    ),
  );
  const versionIndex = lines.indexOf('VERSION="${TAG#v}"');

  assert.ok(tagIndex >= 0, "release must derive TAG from GITHUB_REF_NAME");
  assert.ok(guardIndex > tagIndex, "release must guard TAG before deriving VERSION");
  assert.ok(versionIndex > guardIndex, "release must derive VERSION only after the tag guard");
  assert.doesNotMatch(lines[guardIndex], /\\d/, "release tag guard must use ASCII digit classes");
  return { lines, tagIndex, guardIndex, versionIndex };
}

function assertPublishContract(step) {
  assert.equal(step.shell, undefined, "publish must use the runner's default shell");
  assert.deepEqual(executableLines(step), [
    'gh release create "$TAG" "dist/idea-generator-$TAG.zip" "dist/idea-generator-plugin-$TAG.zip" --verify-tag --generate-notes --title "Idea Generator $TAG"',
  ]);
}

function assertPluginTreeContract(step) {
  assert.equal(step.shell, undefined, step.name + " must use the runner's default shell");
  assertExactRun(step, "node scripts/validate-plugin.mjs dist/idea-generator-plugin --source-root .");
}

function assertPluginArchiveContract(step, expectedArchivePath) {
  assert.equal(step.shell, "pwsh", step.name + " must run under PowerShell");
  const lines = executableLines(step);
  assert.ok(lines.some((line) => line.includes("scripts/validate-plugin-archive.ps1")), step.name + " must validate the Plugin archive");
  assert.ok(lines.some((line) => line.includes(expectedArchivePath)), step.name + " must validate the versioned Plugin archive");
  assert.ok(lines.some((line) => line.includes("-SourceRoot .")), step.name + " must validate against the source root");
}

function assertReleaseTokenScope(workflow) {
  assert.equal(workflow.env?.GH_TOKEN, undefined, "GH_TOKEN must not be workflow-scoped");
  const publishSteps = [];
  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    assert.equal(job.env?.GH_TOKEN, undefined, jobName + " must not have a job-scoped GH_TOKEN");
    for (const step of job.steps ?? []) {
      if (step.name === "Publish GitHub release") {
        publishSteps.push({ jobName, step });
      } else {
        assert.equal(
          step.env?.GH_TOKEN,
          undefined,
          jobName + "/" + (step.name ?? "unnamed") + " must not have a step-scoped GH_TOKEN",
        );
      }
    }
  }
  assert.equal(publishSteps.length, 1, "exactly one publish step may carry GH_TOKEN");
  assert.deepEqual(publishSteps[0].step.env, { GH_TOKEN: "${{ github.token }}" });
  return publishSteps[0].step;
}

function usesActions(workflow, jobName) {
  return stepsOf(workflow, jobName)
    .filter((step) => typeof step.uses === "string")
    .map((step) => step.uses);
}

test("CI triggers on pull requests and main pushes with read-only permissions", () => {
  const { workflow } = readWorkflow("ci");
  const trigger = triggerOf(workflow);

  assert.deepEqual(trigger, {
    pull_request: null,
    push: { branches: ["main"] },
  });
  assert.equal(workflow.permissions, "read-all");

  const jobName = "validate";
  const install = namedStep(workflow, jobName, "Install dependencies");
  const tests = namedStep(workflow, jobName, "Run tests");
  const validation = namedStep(workflow, jobName, "Validate source");
  const pluginBuild = namedStep(workflow, jobName, "Build OpenAI Plugin");
  const pluginTree = namedStep(workflow, jobName, "Validate Plugin Tree");
  const pluginParity = namedStep(workflow, jobName, "Validate Plugin Source Parity");
  const pluginArchive = namedStep(workflow, jobName, "Validate Plugin Archive");
  const packaging = namedStep(workflow, jobName, "Package dry-run");
  assertExactRun(install, "npm ci");
  assertExactRun(tests, "npm test");
  assertExactRun(validation, "npm run validate");
  assert.equal(install.shell, undefined);
  assert.equal(tests.shell, undefined);
  assert.equal(validation.shell, undefined);
  assert.equal(pluginBuild.shell, "pwsh");
  assertExactRun(pluginBuild, "./scripts/package-plugin.ps1 -OutputDirectory dist");
  assertPluginTreeContract(pluginTree);
  assertPluginTreeContract(pluginParity);
  assertPluginArchiveContract(pluginArchive, '"idea-generator-plugin-v$version.zip"');
  assert.equal(packaging.shell, "pwsh");
  assertExactRun(packaging, "./scripts/package.ps1 -Version 0.0.0 -OutputDirectory dist");
  assert.ok(stepIndex(workflow, jobName, "Install dependencies") < stepIndex(workflow, jobName, "Run tests"));
  assert.ok(stepIndex(workflow, jobName, "Run tests") < stepIndex(workflow, jobName, "Validate source"));
  assert.ok(stepIndex(workflow, jobName, "Validate source") < stepIndex(workflow, jobName, "Build OpenAI Plugin"));
  assert.ok(stepIndex(workflow, jobName, "Build OpenAI Plugin") < stepIndex(workflow, jobName, "Validate Plugin Tree"));
  assert.ok(stepIndex(workflow, jobName, "Validate Plugin Tree") < stepIndex(workflow, jobName, "Validate Plugin Source Parity"));
  assert.ok(stepIndex(workflow, jobName, "Validate Plugin Source Parity") < stepIndex(workflow, jobName, "Validate Plugin Archive"));
  assert.ok(stepIndex(workflow, jobName, "Validate Plugin Archive") < stepIndex(workflow, jobName, "Package dry-run"));
  assert.ok(stepIndex(workflow, jobName, "Package dry-run") < stepIndex(workflow, jobName, "Verify archive allowlist"));
  assertArchiveContract(namedStep(workflow, jobName, "Verify archive allowlist"));
});

test("CI and release use only the pinned official setup actions", () => {
  const expected = ["actions/checkout@v7", "actions/setup-node@v6"];
  for (const name of Object.keys(workflowPaths)) {
    const { workflow } = readWorkflow(name);
    const jobName = name === "ci" ? "validate" : "release";
    assert.deepEqual(usesActions(workflow, jobName), expected, name + " actions");
  }
});

test("both workflows verify the exact installable archive allowlist", () => {
  for (const name of Object.keys(workflowPaths)) {
    const { workflow } = readWorkflow(name);
    const jobName = name === "ci" ? "validate" : "release";
    assertArchiveContract(namedStep(workflow, jobName, "Verify archive allowlist"));
  }
});

test("release has an exclusive stable-tag trigger and strict tag guard", () => {
  const { text, workflow } = readWorkflow("release");

  assert.deepEqual(triggerOf(workflow), { push: { tags: ["v*"] } });
  assert.deepEqual(workflow.permissions, { contents: "write" });
  assertStableTagContract(namedStep(workflow, "release", "Validate release tag"));
  assert.doesNotMatch(text, /softprops|ncipollo|marvinpinto|semantic-release|release-drafter|vercel|cloudflare/i);
});

test("release executes tests and validation before packaging", () => {
  const { workflow } = readWorkflow("release");
  const jobName = "release";
  const install = namedStep(workflow, jobName, "Install dependencies");
  const tests = namedStep(workflow, jobName, "Run tests");
  const validation = namedStep(workflow, jobName, "Validate source");
  const tagValidation = namedStep(workflow, jobName, "Validate release tag");
  const packaging = namedStep(workflow, jobName, "Package release");
  const pluginPackaging = namedStep(workflow, jobName, "Package Plugin release");
  const pluginTree = namedStep(workflow, jobName, "Validate Plugin Tree");
  const pluginParity = namedStep(workflow, jobName, "Validate Plugin Source Parity");
  const pluginArchive = namedStep(workflow, jobName, "Validate Plugin Archive");

  assertExactRun(install, "npm ci");
  assertExactRun(tests, "npm test");
  assertExactRun(validation, "npm run validate");
  assert.equal(packaging.shell, "pwsh");
  assertExactRun(packaging, './scripts/package.ps1 -Version "${{ env.VERSION }}" -OutputDirectory dist');
  assertStableTagContract(tagValidation);
  assert.ok(stepIndex(workflow, jobName, "Install dependencies") < stepIndex(workflow, jobName, "Run tests"));
  assert.ok(stepIndex(workflow, jobName, "Run tests") < stepIndex(workflow, jobName, "Validate source"));
  assert.ok(stepIndex(workflow, jobName, "Validate source") < stepIndex(workflow, jobName, "Validate release tag"));
  assert.ok(stepIndex(workflow, jobName, "Validate release tag") < stepIndex(workflow, jobName, "Package release"));
  assert.ok(stepIndex(workflow, jobName, "Package release") < stepIndex(workflow, jobName, "Verify archive allowlist"));
  assertArchiveContract(namedStep(workflow, jobName, "Verify archive allowlist"));
  assert.equal(pluginPackaging.shell, "pwsh");
  assertExactRun(pluginPackaging, './scripts/package-plugin.ps1 -Version "${{ env.VERSION }}" -OutputDirectory dist');
  assertPluginTreeContract(pluginTree);
  assertPluginTreeContract(pluginParity);
  assertPluginArchiveContract(pluginArchive, '"idea-generator-plugin-v${{ env.VERSION }}.zip"');
  assert.ok(stepIndex(workflow, jobName, "Package Plugin release") < stepIndex(workflow, jobName, "Validate Plugin Tree"));
  assert.ok(stepIndex(workflow, jobName, "Validate Plugin Tree") < stepIndex(workflow, jobName, "Validate Plugin Source Parity"));
  assert.ok(stepIndex(workflow, jobName, "Validate Plugin Source Parity") < stepIndex(workflow, jobName, "Validate Plugin Archive"));
});

test("release publishes the exact tag archive with a scoped GitHub token", () => {
  const { workflow } = readWorkflow("release");
  const publishStep = assertReleaseTokenScope(workflow);

  assertPublishContract(publishStep);
  assert.ok(
    stepIndex(workflow, "release", "Validate Plugin Archive") <
      stepIndex(workflow, "release", "Publish GitHub release"),
    "release must verify the archive before publishing",
  );
});

test("release token scope rejects tokens added to a second job", () => {
  const jobLevelMutation = structuredClone(readWorkflow("release").workflow);
  jobLevelMutation.jobs.audit = {
    "runs-on": "ubuntu-latest",
    env: { GH_TOKEN: "job-level-decoy" },
    steps: [
      {
        name: "Audit",
        run: "echo audit",
      },
    ],
  };
  assert.throws(
    () => assertReleaseTokenScope(jobLevelMutation),
    assert.AssertionError,
    "workflow token scope must cover every job-level env",
  );

  const stepLevelMutation = structuredClone(readWorkflow("release").workflow);
  stepLevelMutation.jobs.audit = {
    "runs-on": "ubuntu-latest",
    steps: [
      {
        name: "Audit",
        env: { GH_TOKEN: "step-level-decoy" },
        run: "echo audit",
      },
    ],
  };
  assert.throws(
    () => assertReleaseTokenScope(stepLevelMutation),
    assert.AssertionError,
    "workflow token scope must cover every step-level env",
  );
});

test("release token scope permits benign workflow env but rejects workflow GH_TOKEN", () => {
  const benignWorkflowEnv = structuredClone(readWorkflow("release").workflow);
  benignWorkflowEnv.env = { SAFE_FLAG: "1" };
  assert.doesNotThrow(
    () => assertReleaseTokenScope(benignWorkflowEnv),
    "unrelated workflow env must remain permitted",
  );

  const workflowToken = structuredClone(readWorkflow("release").workflow);
  workflowToken.env = { GH_TOKEN: "workflow-level-decoy" };
  assert.throws(
    () => assertReleaseTokenScope(workflowToken),
    assert.AssertionError,
    "workflow-level GH_TOKEN must be rejected",
  );
});

test("workflow contract rejects commented decoys and extra archive entries", () => {
  const ciWorkflow = structuredClone(readWorkflow("ci").workflow);
  const decoyInstall = namedStep(ciWorkflow, "validate", "Install dependencies");
  decoyInstall.run = "# npm ci";
  assert.throws(
    () => assertExactRun(decoyInstall, "npm ci"),
    assert.AssertionError,
    "commented npm commands must not satisfy the executable step contract",
  );

  const releaseWorkflow = structuredClone(readWorkflow("release").workflow);
  const decoyTag = namedStep(releaseWorkflow, "release", "Validate release tag");
  decoyTag.run = executableLines(decoyTag).map((line) => "# " + line).join("\n");
  assert.throws(
    () => assertStableTagContract(decoyTag),
    assert.AssertionError,
    "commented tag guards must not satisfy the executable step contract",
  );

  const archiveStep = namedStep(
    structuredClone(readWorkflow("ci").workflow),
    "validate",
    "Verify archive allowlist",
  );
  const originalArchiveRun = archiveStep.run;
  archiveStep.run = archiveStep.run.replace(
    "    'idea-generator/references/output-format.md'\n",
    "    'idea-generator/references/output-format.md',\n    'idea-generator/extra.txt'\n",
  );
  assert.notEqual(archiveStep.run, originalArchiveRun, "archive mutation must add a real extra entry");
  assert.throws(
    () => assertArchiveContract(archiveStep),
    assert.AssertionError,
    "an extra archive allowlist entry must be rejected",
  );
});
