import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageMetadata = JSON.parse(readFileSync(join(repositoryRoot, "package.json"), "utf8"));
const SOURCE_VERSION = packageMetadata.version;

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

const EXAMPLE_CONTRACTS = new Map([
  ["examples/low.md", "Low / 20"],
  ["examples/medium.md", "Medium / 50"],
  ["examples/high.md", "High / 80"],
]);

function displayPath(value) {
  return value.split(sep).join("/");
}

function isWithinRoot(root, candidate) {
  const rel = relative(root, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function isSymlinkPath(root, candidate) {
  if (!isWithinRoot(root, candidate)) return false;
  const rel = relative(root, candidate);
  let current = root;
  if (rel === "") return false;
  for (const part of rel.split(sep)) {
    current = join(current, part);
    try {
      if (lstatSync(current).isSymbolicLink()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

function enumerate(root, diagnostics, mode) {
  const files = new Map();
  const kinds = new Map();
  const entries = [];
  const excludedDevelopmentTrees = mode === "source" ? new Set([".git", "node_modules", "dist"]) : new Set();

  function walk(directory) {
    let children;
    try {
      children = readdirSync(directory, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    } catch (error) {
      diagnostics.push(`cannot read directory ${displayPath(relative(root, directory)) || "."}: ${error.message}`);
      return;
    }
    for (const child of children) {
      if (excludedDevelopmentTrees.has(child.name)) continue;
      const absolute = join(directory, child.name);
      const relativeName = displayPath(relative(root, absolute));
      entries.push(relativeName);
      if (child.isSymbolicLink()) {
        diagnostics.push(`${relativeName} is a symbolic link or junction`);
        files.set(relativeName, "symlink");
        kinds.set(relativeName, "symlink");
      } else if (child.isDirectory()) {
        kinds.set(relativeName, "directory");
        walk(absolute);
      } else {
        files.set(relativeName, "file");
        kinds.set(relativeName, "file");
      }
    }
  }

  walk(root);
  return { entries: entries.sort(), files, kinds };
}

function extractFrontmatter(contents, diagnostics) {
  const opening = contents.match(/^---\r?\n/);
  if (!opening) {
    diagnostics.push("SKILL.md must begin with YAML frontmatter");
    return null;
  }
  const closingPattern = /^---\r?$/gm;
  closingPattern.lastIndex = opening[0].length;
  const closing = closingPattern.exec(contents);
  if (!closing) {
    diagnostics.push("SKILL.md frontmatter is missing a closing delimiter");
    return null;
  }
  const yamlText = contents.slice(opening[0].length, closing.index);
  try {
    return YAML.parse(yamlText) ?? {};
  } catch (error) {
    diagnostics.push(`invalid YAML frontmatter: ${error.message}`);
    return null;
  }
}

function validateMetadata(skillRoot, diagnostics, files) {
  if (files.get("SKILL.md") !== "file") return;
  const skillPath = join(skillRoot, "SKILL.md");
  let contents;
  try {
    contents = readFileSync(skillPath, "utf8");
  } catch {
    return;
  }
  const metadata = extractFrontmatter(contents, diagnostics);
  if (!metadata) return;
  if (metadata.name !== "idea-generator") diagnostics.push("name must equal idea-generator");
  if (typeof metadata.description !== "string" || metadata.description.trim().length === 0) {
    diagnostics.push("description must be non-empty");
  } else if (metadata.description.length > 1024) {
    diagnostics.push("description must be at most 1024 characters");
  }
  if (metadata.license !== "MIT") diagnostics.push("license must equal MIT");
  if (metadata.metadata?.author !== "Ludi Lab") diagnostics.push("author must equal Ludi Lab");
  if (metadata.metadata?.version !== SOURCE_VERSION) diagnostics.push(`version must equal ${SOURCE_VERSION}`);
}

function markdownTargetIsExternal(target) {
  return /^[A-Za-z]:[\\/]/.test(target)
    || /^\\\\/.test(target)
    || /^\/\//.test(target)
    || /^\/(?!\/)/.test(target);
}

function stripMarkdownTarget(target) {
  const trimmed = target.trim();
  const withoutTitle = trimmed.startsWith("<")
    ? trimmed.slice(1, trimmed.indexOf(">", 1) >= 0 ? trimmed.indexOf(">", 1) : undefined)
    : trimmed.split(/\s+/, 1)[0];
  return withoutTitle.split(/[?#]/, 1)[0];
}

function validateMarkdownTarget(root, relativeName, absolute, rawTarget, diagnostics) {
  const target = stripMarkdownTarget(rawTarget);
  if (!target || target.startsWith("#")) return;
  if (markdownTargetIsExternal(target)) {
    diagnostics.push(`${relativeName} contains an absolute Markdown target: ${rawTarget}`);
    return;
  }
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)) return;
  const targetPath = resolve(dirname(absolute), target);
  if (!isWithinRoot(root, targetPath)) {
    diagnostics.push(`${relativeName} Markdown target is outside the Skill root: ${rawTarget}`);
    return;
  }
  if (isSymlinkPath(root, targetPath)) {
    diagnostics.push(`${relativeName} Markdown target reaches a symbolic link or junction: ${rawTarget}`);
    return;
  }
  try {
    lstatSync(targetPath);
  } catch {
    diagnostics.push(`${relativeName} contains a broken Markdown link: ${rawTarget}`);
  }
}

function validateMarkdownFile(root, relativeName, diagnostics) {
  const absolute = join(root, relativeName.split("/").join(sep));
  let contents;
  try {
    contents = readFileSync(absolute, "utf8");
  } catch {
    return;
  }
  const markdownLinkPattern = /!?\[[^\]]*\]\(([^)\r\n]+)\)/g;
  for (const match of contents.matchAll(markdownLinkPattern)) {
    const rawTarget = match[1].trim();
    validateMarkdownTarget(root, relativeName, absolute, rawTarget, diagnostics);
  }
  const markdownReferencePattern = /^\s{0,3}\[[^\]]+\]:\s*(<[^>\r\n]+>|[^\s\r\n]+)/gm;
  for (const match of contents.matchAll(markdownReferencePattern)) {
    validateMarkdownTarget(root, relativeName, absolute, match[1], diagnostics);
  }
}

function validateExamples(root, diagnostics, files) {
  for (const [relativeName, expectedMutation] of EXAMPLE_CONTRACTS) {
    if (files.get(relativeName) !== "file") continue;
    let contents;
    try {
      contents = readFileSync(join(root, relativeName.split("/").join(sep)), "utf8");
    } catch {
      continue;
    }
    if (!new RegExp(`\\b${expectedMutation.replace(" / ", "\\s*\\/\\s*")}\\b`, "i").test(contents)) {
      diagnostics.push(`${relativeName} must declare ${expectedMutation}`);
    }
    const ideaIndex = contents.search(/^##\s+Idea\b/im);
    const dnaAfterIdea = ideaIndex >= 0 && /^###\s+DNA\b/im.test(contents.slice(ideaIndex));
    if (!dnaAfterIdea) diagnostics.push(`${relativeName} must contain result-level DNA`);
  }
}

export const SECRET_RULES = Object.freeze([
  ["private-key header", /-----BEGIN [^-\r\n]*PRIVATE KEY-----/i],
  ["token prefix", /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{8,}|npm_[A-Za-z0-9]{12,}|pypi-[A-Za-z0-9_-]{12,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|Bearer\s+[A-Za-z0-9._-]{12,})\b/i],
  ["secret assignment", /\b(?:api[_-]?key|secret|token|password|passwd|private[_-]?key)\s*[:=]\s*["']?[^\s"']{4,}/i],
  [".env filename", /(?:^|[\s"'(\\/])\.env(?:[.\-_/\\]|$)/i],
  ["Windows user-profile path", /\b[A-Za-z]:\\Users\\[^\\/\r\n]+(?:\\[^\\/\r\n]+)*/i],
  ["Unix home path", /(?:^|[\s"'(])(?:~\/|\/home\/[^\s"')]+|\/Users\/[^\s"')]+)/i],
  ["UNC path", /(?:^|[\s"'(])(?:\\\\[^\\/\s]+\\[^\r\n\s]+|\/\/[^\/\s]+\/[^\r\n\s]+)/],
]);

function scanSecrets(root, files, diagnostics) {
  for (const relativeName of RELEASE_FILES) {
    if (files.get(relativeName) !== "file") continue;
    let contents;
    try {
      contents = readFileSync(join(root, relativeName.split("/").join(sep)), "utf8");
    } catch {
      continue;
    }
    for (const [label, pattern] of SECRET_RULES) {
      if (pattern.test(contents)) diagnostics.push(`${relativeName} contains potential secret (${label})`);
    }
  }
}

function validateFileSet(mode, root, entries, files, kinds, diagnostics) {
  for (const required of RELEASE_FILES) {
    if (files.get(required) !== "file") diagnostics.push(`missing required file: ${required}`);
  }
  if (mode === "source" && files.get("CHANGELOG.md") !== "file") diagnostics.push("missing required file: CHANGELOG.md");
  if (mode !== "package") return;
  if (basename(root) !== "idea-generator") diagnostics.push("package root basename must equal idea-generator");
  const expected = new Set(RELEASE_FILES);
  const expectedDirectories = new Set(["agents", "assets", "examples", "references"]);
  for (const entry of entries) {
    if (expected.has(entry) || expectedDirectories.has(entry)) continue;
    if (kinds.get(entry) === "file") diagnostics.push(`unexpected package file: ${entry}`);
    else diagnostics.push(`unexpected package entry: ${entry}`);
  }
}

export function validateSkill(skillRoot, { mode = "source" } = {}) {
  const diagnostics = [];
  if (mode !== "source" && mode !== "package") {
    return [`invalid validation mode: ${mode}`];
  }
  const root = resolve(String(skillRoot));
  let rootStat;
  try {
    rootStat = lstatSync(root);
  } catch {
    return [`Skill root does not exist: ${displayPath(root)}`];
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) return [`Skill root must be a directory: ${displayPath(root)}`];

  const { entries, files, kinds } = enumerate(root, diagnostics, mode);
  validateFileSet(mode, root, entries, files, kinds, diagnostics);
  validateMetadata(root, diagnostics, files);
  for (const relativeName of RELEASE_FILES) {
    if (relativeName.endsWith(".md") && files.get(relativeName) === "file") validateMarkdownFile(root, relativeName, diagnostics);
  }
  validateExamples(root, diagnostics, files);
  scanSecrets(root, files, diagnostics);
  return diagnostics.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function runCli() {
  const [skillRoot, ...flags] = process.argv.slice(2);
  const modeIndex = flags.indexOf("--mode");
  const mode = modeIndex >= 0 ? flags[modeIndex + 1] : "source";
  if (!skillRoot || !mode) {
    console.error("Usage: node scripts/validate.mjs <skill-root> --mode source|package");
    process.exitCode = 1;
    return;
  }
  const diagnostics = validateSkill(skillRoot, { mode });
  if (diagnostics.length > 0) {
    for (const diagnostic of diagnostics) console.error(diagnostic);
    process.exitCode = 1;
  } else {
    console.log(`Validation passed (${mode})`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
