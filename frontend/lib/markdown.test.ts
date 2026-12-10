import { describe, expect, it } from "vitest";
import { escapeMarkdown, inline, markdown, paragraphs } from "./markdown";

describe("markdown", () => {
  it("never turns indented text into a code block", () => {
    const html = markdown.parse("1. Clause\n    a. Sub-clause:\n\n            i. Deeply indented item;", { async: false });
    expect(html).not.toContain("<pre");
    expect(html).not.toContain("<code");
    expect(html).toContain("i. Deeply indented item;");
  });

  it("still renders the templates' Markdown and inline HTML", () => {
    const html = markdown.parse('# Title\n\n1. <span class="header_2">Service</span>\n\n| a | b |\n|---|---|\n| 1 | 2 |', {
      async: false,
    });
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain('<span class="header_2">Service</span>');
    expect(html).toContain("<table>");
  });
});

describe("escaping user input", () => {
  it("escapes Markdown and HTML syntax", () => {
    expect(escapeMarkdown("*a* [b](c) <i>")).toBe("\\*a\\* \\[b\\]\\(c\\) \\<i\\>");
    expect(markdown.parse(inline("<img src=x> **bold**"), { async: false })).toBe("<p>&lt;img src=x&gt; **bold**</p>\n");
  });

  it("inline collapses line breaks; paragraphs keeps one paragraph per line", () => {
    expect(inline("  a\n b  ")).toBe("a b");
    expect(paragraphs("one\n\n two \n")).toBe("one\n\ntwo");
  });
});
