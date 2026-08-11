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
  assert.equal(existsSync(path), true, `${name} workflow must exist at ${path}`);
  const text = readFileSync(path, "utf8");
  const workflow = parse(text);
  assert.equal(typeof workflow, "object", `${name} workflow must parse as YAML`);
  return { text, workflow };
}

function triggerOf(workflow) {
  // YAML 1.1 parsers may expose the unquoted `on` key as boolean true.
  return workflow.on ?? workflow[true];
}

function stepsOf(workflow, jobName) {
  return workflow.jobs?.[jobName]?.steps ?? [];
}

function runCommands(workflow, jobName) {
  return stepsOf(workflow, jobName)
    .filter((step) => typeof step.run === "string")
    .map((step) => step.run);
}

function usesActions(workflow, jobName) {
  return stepsOf(workflow, jobName)
    .filter((step) => typeof step.uses === "string")
    .map((step) => step.uses);
}

test("CI triggers on pull requests and main pushes with read-only permissions", () => {
  const { workflow } = readWorkflow("ci");
  const trigger = triggerOf(workflow);

  assert.ok(trigger, "CI trigger definition is required");
  assert.ok(Object.hasOwn(trigger, "pull_request"));
  assert.deepEqual(trigger.push?.branches, ["main"]);
  assert.equal(workflow.permissions, "read-all");

  const commands = runCommands(workflow, "validate").join("\n");
  assert.match(commands, /\bnpm ci\b/);
  assert.match(commands, /\bnpm test\b/);
  assert.match(commands, /\bnpm run validate\b/);
  assert.match(commands, /scripts[\\/]package\.ps1/);
  assert.match(commands, /-Version\s+0\.0\.0/);
  assert.match(commands, /-OutputDirectory\s+dist/);
});

test("CI and release use only the pinned official setup actions", () => {
  const expected = ["actions/checkout@v7", "actions/setup-node@v6"];
  for (const name of Object.keys(workflowPaths)) {
    const { workflow } = readWorkflow(name);
    const jobName = name === "ci" ? "validate" : "release";
    assert.deepEqual(usesActions(workflow, jobName), expected, `${name} actions`);
  }
});

test("both workflows verify the exact installable archive allowlist", () => {
  for (const name of Object.keys(workflowPaths)) {
    const { text } = readWorkflow(name);
    assert.match(text, /Archive allowlist/);
    assert.match(text, /Compare-Object\s+\$expected\s+\$actual/);
    for (const releaseFile of RELEASE_FILES) {
      assert.match(
        text,
        new RegExp(releaseFile.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
        `${name} archive allowlist must include ${releaseFile}`,
      );
    }
  }
});

test("release runs only for pushed v-star tags with stable ASCII SemVer validation", () => {
  const { text, workflow } = readWorkflow("release");
  const trigger = triggerOf(workflow);

  assert.deepEqual(trigger?.push?.tags, ["v*"]);
  assert.deepEqual(workflow.permissions, { contents: "write" });

  const commands = runCommands(workflow, "release");
  const tagValidation = commands.find((command) => command.includes("GITHUB_REF_NAME"));
  assert.ok(tagValidation, "release must validate GITHUB_REF_NAME");
  assert.match(
    tagValidation,
    /\^v\(0\|\[1-9\]\[0-9\]\*\)\\\.\(0\|\[1-9\]\[0-9\]\*\)\\\.\(0\|\[1-9\]\[0-9\]\*\)\$\s*\]\]/,
  );
  assert.doesNotMatch(tagValidation, /\^v\\d\+\\\.\\d\+\\\.\\d\+\$/);

  const tagIndex = tagValidation.indexOf("TAG=");
  const guardIndex = tagValidation.indexOf("=~");
  const versionIndex = tagValidation.search(/VERSION="\$\{TAG#v\}"/);
  assert.ok(tagIndex >= 0 && guardIndex > tagIndex, "TAG must derive from GITHUB_REF_NAME");
  assert.ok(versionIndex > guardIndex, "VERSION must derive only after the stable tag guard");

  assert.doesNotMatch(text, /uses:\s*(?!actions\/(?:checkout|setup-node)@v(?:7|6)\b)[^\s]+/i);
  assert.doesNotMatch(text, /softprops|ncipollo|marvinpinto|semantic-release|release-drafter|vercel|cloudflare/i);
});

test("release validates and tests before packaging with the tag-derived version", () => {
  const { workflow } = readWorkflow("release");
  const commands = runCommands(workflow, "release");
  const npmCiIndex = commands.findIndex((command) => /\bnpm ci\b/.test(command));
  const npmTestIndex = commands.findIndex((command) => /\bnpm test\b/.test(command));
  const validateIndex = commands.findIndex((command) => /\bnpm run validate\b/.test(command));
  const packageIndex = commands.findIndex((command) => /scripts[\\/]package\.ps1/.test(command));

  assert.ok(npmCiIndex >= 0 && npmTestIndex > npmCiIndex);
  assert.ok(validateIndex > npmTestIndex);
  assert.ok(packageIndex > validateIndex);
  assert.match(commands[packageIndex], /-Version\s+.*(?:env\.VERSION|\$VERSION)/);
});

test("release publishes the exact tag archive with a scoped GitHub token", () => {
  const { workflow } = readWorkflow("release");
  const steps = stepsOf(workflow, "release");
  const publishStep = steps.find(
    (step) => typeof step.run === "string" && /gh\s+release\s+create/.test(step.run),
  );
  assert.ok(publishStep, "release must publish through gh release create");
  assert.match(
    publishStep.run,
    /gh\s+release\s+create\s+"\$TAG"\s+"dist\/idea-generator-\$TAG\.zip"\s+--verify-tag\s+--generate-notes\s+--title\s+"Idea Generator \$TAG"/,
  );
  assert.deepEqual(publishStep.env, { GH_TOKEN: "${{ github.token }}" });
  assert.equal(workflow.jobs.release.env, undefined, "GH_TOKEN must not be job-scoped");
  for (const step of steps) {
    if (step === publishStep) continue;
    assert.equal(step.env?.GH_TOKEN, undefined, "GH_TOKEN must exist only on the publish step");
  }
});
