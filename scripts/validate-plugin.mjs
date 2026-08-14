import { createHash } from "node:crypto";
import {
  lstatSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASE_FILES, SECRET_RULES, validateSkill } from "./validate.mjs";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN_ROOT_NAME = "idea-generator-plugin";
const REQUIRED_MANIFEST_FIELDS = ["name", "version", "description", "skills"];
const REQUIRED_INTERFACE_FIELDS = [
  "displayName",
  "shortDescription",
  "longDescription",
  "developerName",
  "category",
  "composerIcon",
  "logo",
];
const FORBIDDEN_MANIFEST_FIELDS = ["mcpServers", "apps", "hooks"];
const IMAGE_EXTENSIONS = new Set([".svg", ".png", ".jpg", ".jpeg", ".webp"]);
const FINAL_DIRECTORY_SHORT_DESCRIPTION_LIMIT = 30;
const FORBIDDEN_PATH_RULES = [
  ["MCP/App configuration", /(?:^|\/)\.(?:mcp|app)\.json$/i],
  ["App directory", /(?:^|\/)apps(?:\/|$)/i],
  ["MCP server path", /(?:^|\/)(?:mcp|mcp-server|mcp-servers)(?:\/|$)/i],
  ["Git metadata", /(?:^|\/)\.git(?:\/|$)/i],
  ["development dependency tree", /(?:^|\/)(?:node_modules|coverage|cache|tmp|temp|dist)(?:\/|$)/i],
  ["environment file", /(?:^|\/)\.env(?:[./_-]|$)/i],
  ["credential path", /(?:^|\/)(?:credentials?|secrets?|tokens?)(?:[./_-]|$)/i],
];
const UNSAFE_TEXT_RULES = [
  ["private-key header", /-----BEGIN [^-\r\n]*PRIVATE KEY-----/i],
  ["absolute filesystem path", /(?:^|[\s"'(])(?:[A-Za-z]:[\\/]|\\\\[^\\/\s]+[\\/]|\/(?:home|Users|private|etc|var|tmp)(?:\/|\b))/i],
  ["parent traversal", /(?:^|[\s"'(])\.\.(?:[\\/]|$)/],
];

function displayPath(value) {
  return value.split(sep).join("/");
}

function sortedDiagnostics(diagnostics) {
  return diagnostics.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function enumeratePlugin(root, diagnostics) {
  const entries = [];
  const files = new Map();
  const kinds = new Map();

  function walk(directory) {
    let children;
    try {
      children = readdirSync(directory, { withFileTypes: true }).sort((a, b) => (
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0
      ));
    } catch (error) {
      diagnostics.push(`cannot read Plugin directory: ${error.message}`);
      return;
    }

    for (const child of children) {
      const absolute = join(directory, child.name);
      const relativeName = displayPath(relative(root, absolute));
      entries.push(relativeName);
      if (child.isSymbolicLink()) {
        diagnostics.push(`${relativeName} is a symbolic link or junction`);
        kinds.set(relativeName, "symlink");
      } else if (child.isDirectory()) {
        kinds.set(relativeName, "directory");
        walk(absolute);
      } else if (child.isFile()) {
        kinds.set(relativeName, "file");
        files.set(relativeName, absolute);
      } else {
        kinds.set(relativeName, "other");
        diagnostics.push(`${relativeName} is not a regular file or directory`);
      }
    }
  }

  walk(root);
  return { entries: entries.sort(), files, kinds };
}

function expectedDirectories() {
  const directories = new Set([".codex-plugin", "skills"]);
  for (const relativeName of RELEASE_FILES.map((file) => `skills/idea-generator/${file}`)) {
    let current = dirname(relativeName).replaceAll(sep, "/");
    while (current && current !== ".") {
      directories.add(current);
      const parent = dirname(current).replaceAll(sep, "/");
      if (parent === current) break;
      current = parent;
    }
  }
  return directories;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function readSourceVersion(sourceRoot, diagnostics) {
  try {
    const metadata = JSON.parse(readFileSync(join(sourceRoot, "package.json"), "utf8"));
    if (typeof metadata.version !== "string") throw new Error("version must be a string");
    return metadata.version;
  } catch (error) {
    diagnostics.push(`cannot read source package version: ${error.message}`);
    return null;
  }
}

function parseSvgNumber(value) {
  if (typeof value !== "string" || !/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function validateSvgDimensions(assetPath, relativeName, diagnostics) {
  let contents;
  try {
    contents = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(assetPath));
  } catch (error) {
    diagnostics.push(`${relativeName} is not valid UTF-8 SVG: ${error.message}`);
    return;
  }

  const rootMatch = contents.trim().replace(/^\uFEFF/, "").match(/<svg\b([^>]*)>/i);
  if (!rootMatch) {
    diagnostics.push(`${relativeName} is not a valid SVG root`);
    return;
  }
  const attributes = rootMatch[1];
  const attribute = (name) => attributes.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1]?.trim();
  const widthValue = attribute("width");
  const heightValue = attribute("height");
  const viewBoxValue = attribute("viewBox");
  let dimensions = null;

  if (viewBoxValue !== undefined) {
    const values = viewBoxValue.split(/[\s,]+/).filter(Boolean).map(Number);
    if (values.length !== 4 || values.some((value) => !Number.isFinite(value)) || values[2] <= 0 || values[3] <= 0) {
      diagnostics.push(`${relativeName} has an invalid SVG viewBox`);
      return;
    }
    dimensions = [values[2], values[3]];
  }

  if (widthValue !== undefined || heightValue !== undefined) {
    const width = parseSvgNumber(widthValue);
    const height = parseSvgNumber(heightValue);
    if (width === null || height === null) {
      diagnostics.push(`${relativeName} must use numeric SVG width and height`);
      return;
    }
    if (width !== height) diagnostics.push(`${relativeName} must be square`);
    if (width < 48 || height < 48) diagnostics.push(`${relativeName} dimensions must be at least 48x48`);
    if (dimensions === null) dimensions = [width, height];
  }

  if (dimensions === null) {
    diagnostics.push(`${relativeName} must define a numeric SVG viewBox or width and height`);
    return;
  }
  if (dimensions[0] !== dimensions[1]) diagnostics.push(`${relativeName} viewBox must be square`);
  if (dimensions[0] < 48 || dimensions[1] < 48) diagnostics.push(`${relativeName} viewBox dimensions must be at least 48x48`);
}

function resolveManifestAsset(pluginRoot, manifestPath, field, files, diagnostics) {
  if (typeof manifestPath !== "string" || manifestPath.trim().length === 0) {
    diagnostics.push(`interface.${field} is required`);
    return null;
  }
  if (!manifestPath.startsWith("./") || isAbsolute(manifestPath)) {
    diagnostics.push(`interface.${field} must be a relative path starting with ./`);
    return null;
  }
  const candidate = manifestPath.slice(2).replaceAll("/", sep);
  const resolvedCandidate = resolve(pluginRoot, candidate);
  const relativeCandidate = displayPath(relative(pluginRoot, resolvedCandidate));
  if (!relativeCandidate || relativeCandidate === ".." || relativeCandidate.startsWith("../") || relativeCandidate.includes("/../")) {
    diagnostics.push(`interface.${field} must stay inside the Plugin root`);
    return null;
  }
  const assetPath = files.get(relativeCandidate);
  if (!assetPath) {
    diagnostics.push(`interface.${field} referenced image does not exist: ${manifestPath}`);
    return null;
  }
  const extension = manifestPath.slice(manifestPath.lastIndexOf(".")).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(extension)) diagnostics.push(`interface.${field} must reference an image asset`);
  if (extension === ".svg") validateSvgDimensions(assetPath, relativeCandidate, diagnostics);
  return assetPath;
}

function validateManifest(pluginRoot, files, sourceVersion, diagnostics) {
  const manifestRelative = ".codex-plugin/plugin.json";
  const manifestPath = files.get(manifestRelative);
  if (!manifestPath) return;

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    diagnostics.push(`manifest is not valid JSON: ${error.message}`);
    return;
  }
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    diagnostics.push("manifest must be a JSON object");
    return;
  }

  for (const field of REQUIRED_MANIFEST_FIELDS) {
    if (!(field in manifest)) diagnostics.push(`manifest is missing required field: ${field}`);
  }
  if (manifest.name !== "idea-generator") diagnostics.push("manifest name must equal idea-generator");
  if (typeof manifest.version !== "string" || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version)) {
    diagnostics.push("manifest version must be a stable semantic version");
  } else if (sourceVersion && manifest.version !== sourceVersion) {
    diagnostics.push(`manifest version must equal source version ${sourceVersion}`);
  }
  if (typeof manifest.description !== "string" || manifest.description.trim().length === 0) {
    diagnostics.push("manifest description must be non-empty");
  }
  if (manifest.skills !== "./skills/") diagnostics.push("manifest skills path must equal ./skills/");
  const manifestInterface = manifest.interface;
  if (!manifestInterface || typeof manifestInterface !== "object" || Array.isArray(manifestInterface)) {
    diagnostics.push("manifest interface must be an object");
  } else {
    for (const field of REQUIRED_INTERFACE_FIELDS) {
      if (!(field in manifestInterface)) diagnostics.push(`interface.${field} is required`);
    }
    if (typeof manifestInterface.shortDescription !== "string" || manifestInterface.shortDescription.trim().length === 0) {
      diagnostics.push("interface.shortDescription must be non-empty");
    } else if (manifestInterface.shortDescription.length > FINAL_DIRECTORY_SHORT_DESCRIPTION_LIMIT) {
      diagnostics.push(`interface.shortDescription must be at most ${FINAL_DIRECTORY_SHORT_DESCRIPTION_LIMIT} characters for final directory submission`);
    }
    if (manifestInterface.category !== "Creativity") diagnostics.push("interface.category must equal Creativity");
    resolveManifestAsset(pluginRoot, manifestInterface.composerIcon, "composerIcon", files, diagnostics);
    resolveManifestAsset(pluginRoot, manifestInterface.logo, "logo", files, diagnostics);
  }
  for (const field of FORBIDDEN_MANIFEST_FIELDS) {
    if (field in manifest) diagnostics.push(`${field} is forbidden for a skills-only Plugin`);
  }
}

function validateFileSet(pluginRoot, entries, files, kinds, diagnostics) {
  const expectedFiles = new Set([
    ".codex-plugin/plugin.json",
    ...RELEASE_FILES.map((file) => `skills/idea-generator/${file}`),
  ]);
  const expectedDirs = expectedDirectories();

  if (basename(pluginRoot) !== PLUGIN_ROOT_NAME) diagnostics.push(`Plugin root basename must equal ${PLUGIN_ROOT_NAME}`);
  for (const expected of expectedFiles) {
    if (kinds.get(expected) !== "file") {
      const label = expected === ".codex-plugin/plugin.json" ? "manifest" : "packaged file";
      diagnostics.push(`missing ${label}: ${expected}`);
    }
  }
  for (const entry of entries) {
    if (expectedFiles.has(entry)) {
      if (kinds.get(entry) !== "file") diagnostics.push(`expected regular file: ${entry}`);
      continue;
    }
    if (expectedDirs.has(entry)) {
      if (kinds.get(entry) !== "directory") diagnostics.push(`expected directory: ${entry}`);
      continue;
    }
    if (kinds.get(entry) === "file") diagnostics.push(`unexpected plugin file: ${entry}`);
    else diagnostics.push(`unexpected plugin entry: ${entry}`);
  }

  for (const entry of entries) {
    for (const [label, pattern] of FORBIDDEN_PATH_RULES) {
      if (pattern.test(entry)) diagnostics.push(`${entry} contains forbidden ${label}`);
    }
  }
}

function scanPackagedText(files, diagnostics) {
  for (const [relativeName, absolute] of files) {
    let contents;
    try {
      contents = readFileSync(absolute, "utf8");
    } catch (error) {
      diagnostics.push(`cannot read packaged file ${relativeName}: ${error.message}`);
      continue;
    }
    for (const [label, pattern] of SECRET_RULES) {
      pattern.lastIndex = 0;
      if (pattern.test(contents)) diagnostics.push(`${relativeName} contains potential secret (${label})`);
    }
    for (const [label, pattern] of UNSAFE_TEXT_RULES) {
      pattern.lastIndex = 0;
      if (pattern.test(contents)) diagnostics.push(`${relativeName} contains unsafe ${label}`);
    }
  }
}

function validateSourceParity(sourceRoot, skillRoot, files, diagnostics) {
  for (const relativeName of RELEASE_FILES) {
    const packagedRelative = `skills/idea-generator/${relativeName}`;
    const packagedPath = files.get(packagedRelative);
    const sourcePath = join(sourceRoot, relativeName.split("/").join(sep));
    if (!packagedPath) continue;
    try {
      if (sha256(sourcePath) !== sha256(packagedPath)) {
        diagnostics.push(`content hash mismatch: ${relativeName}`);
      }
    } catch (error) {
      diagnostics.push(`cannot compare source parity for ${relativeName}: ${error.message}`);
    }
  }
  if (!files.get("skills/idea-generator/SKILL.md")) return;
  const skillDiagnostics = validateSkill(skillRoot, { mode: "package" });
  for (const diagnostic of skillDiagnostics) diagnostics.push(`packaged Skill: ${diagnostic}`);
}

export function validatePluginTree(pluginRoot, { sourceRoot = repositoryRoot } = {}) {
  const diagnostics = [];
  const root = resolve(String(pluginRoot));
  const source = resolve(String(sourceRoot));
  let rootStat;
  try {
    rootStat = lstatSync(root);
  } catch {
    return [`Plugin root does not exist: ${displayPath(root)}`];
  }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) {
    return [`Plugin root must be a directory: ${displayPath(root)}`];
  }

  const { entries, files, kinds } = enumeratePlugin(root, diagnostics);
  validateFileSet(root, entries, files, kinds, diagnostics);
  const sourceVersion = readSourceVersion(source, diagnostics);
  validateManifest(root, files, sourceVersion, diagnostics);
  scanPackagedText(files, diagnostics);
  validateSourceParity(source, join(root, "skills", "idea-generator"), files, diagnostics);
  return sortedDiagnostics(diagnostics);
}

function runCli() {
  const [pluginRoot, ...flags] = process.argv.slice(2);
  const sourceIndex = flags.indexOf("--source-root");
  const sourceRoot = sourceIndex >= 0 ? flags[sourceIndex + 1] : repositoryRoot;
  if (!pluginRoot || !sourceRoot) {
    console.error("Usage: node scripts/validate-plugin.mjs <plugin-root> --source-root <source-root>");
    process.exitCode = 1;
    return;
  }
  const diagnostics = validatePluginTree(pluginRoot, { sourceRoot });
  if (diagnostics.length > 0) {
    for (const diagnostic of diagnostics) console.error(diagnostic);
    process.exitCode = 1;
  } else {
    console.log("Plugin validation passed");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) runCli();
