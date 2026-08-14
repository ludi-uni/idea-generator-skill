import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const readme = readFileSync("README.md", "utf8").replace(/\r\n/g, "\n");

test("README contains required sections and content", () => {
  const required = [
    "# Idea Generator",
    "Try the Web Demo",
    "https://idea.ludi-lab.com/",
    "日本語クイックスタート",
    "How It Works",
    "Install in ChatGPT",
    "Install in Claude.ai",
    "Install as Agent Skill",
    "Install as OpenAI Plugin",
    "Status: Not yet published to the public Plugin Directory",
    "Build Plugin Package",
    "Validate",
    "Architecture",
    "Single Source of Truth",
    "idea-generator-plugin-v",
    "package.json",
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

  for (const phrase of required) {
    assert.match(readme, new RegExp(phrase));
  }

  const orderedHeadings = [
    "# Idea Generator",
    "## Try the Web Demo",
    "## 日本語クイックスタート",
    "## How It Works",
    "## Install in ChatGPT",
    "## Install in Claude.ai",
    "## Mutation Levels",
    "### Low",
    "### Medium",
    "### High",
    "## Compatibility",
    "## Repository Structure",
    "## Development",
    "## Release",
    "## MIT License",
  ];

  const headingPositions = orderedHeadings.map((heading) => {
    const position = readme.indexOf(`${heading}\n`);
    assert.ok(position >= 0, `Missing heading: ${heading}`);
    return position;
  });
  for (let i = 1; i < headingPositions.length; i++) {
    assert.ok(
      headingPositions[i - 1] < headingPositions[i],
      `Expected ${orderedHeadings[i - 1]} to appear before ${orderedHeadings[i]}`,
    );
  }
});

test("README links to official references", () => {
  const officialChatGPTHelp = "https://help.openai.com/en/articles/20001066";
  const officialClaudeSkills = "https://support.claude.com/en/articles/12512180-use-skills-in-claude";
  const agentSkillsSpecification = "https://openagentskills.dev/docs/specification";

  assert.match(readme, new RegExp(officialChatGPTHelp));
  assert.match(readme, new RegExp(officialClaudeSkills));
  assert.match(readme, new RegExp(agentSkillsSpecification));
  assert.match(readme, /may work/i);
  assert.match(readme, /not guaranteed/i);
});

test("README provides the direct OpenAI Plugin installation link", () => {
  const pluginInstallUrl = "https://chatgpt.com/plugins/plugins_6a7eaa927ac48191b4346001cee2da3c";
  assert.ok(
    readme.includes(`[Install Idea Generator as an OpenAI Plugin](${pluginInstallUrl})`),
  );
});

test("README does not over-claim compatibility or marketing language", () => {
  const forbidden = [
    /Gemini/i,
    /\bworks everywhere\b/i,
    /\bfully compatible\b/i,
    /\brevolutionary\b/i,
    /\bnext-generation\b/i,
    /\bultimate\b/i,
  ];

  for (const pattern of forbidden) {
    assert.doesNotMatch(readme, pattern);
  }
});
