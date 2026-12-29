import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const readme = read("README.md");

describe("README points at the docs site", () => {
  it.each(["mcpServers", "claude mcp add", "Settings", "/auth.md"])("has no setup steps: %s", (text) => {
    expect(readme).not.toContain(text);
  });

  it("states no counts, which go stale with each release", () => {
    expect(readme).not.toMatch(/\b\d+ (reusable |read-only )?(tools|prompts?|resources|skills)\b/);
  });

  it("keeps the id the npm deprecation notice links to", () => {
    expect(readme).toContain('<a id="deprecated-stdio-and-api-key-auth"></a>');
  });

  it.each(["overview", "connect", "tools", "prompts-and-resources"])("links to /mcp/%s", (page) => {
    expect(readme).toContain(`https://docs.sequentum.com/mcp/${page}`);
  });
});

it.each([
  ["tool-reference", "tools"],
  ["prompts-reference", "prompts-and-resources"],
  ["resources-reference", "prompts-and-resources"],
  ["troubleshooting", "connect"],
])("docs/%s.md is only a pointer to /mcp/%s", (file, page) => {
  const text = read(`docs/${file}.md`);
  expect(text).toContain(`https://docs.sequentum.com/mcp/${page}`);
  expect(text.trim().split("\n").length).toBeLessThanOrEqual(5);
});
