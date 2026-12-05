import { expect, it } from "vitest";
import { mergeMarkdown } from "./merge";

it("mergeMarkdown joins the trimmed bodies with the separator", () => {
  const parts = [
    { title: "Deploy", bodyMd: "  Step one  " },
    { title: "", bodyMd: "Step two" },
  ];
  expect(mergeMarkdown(parts, "blank")).toBe("Step one\n\nStep two");
  expect(mergeMarkdown(parts, "rule")).toBe("Step one\n\n---\n\nStep two");
  expect(mergeMarkdown(parts, "heading")).toBe("## Deploy\n\nStep one\n\n## Untitled\n\nStep two");
  expect(mergeMarkdown([], "heading")).toBe("");
});
