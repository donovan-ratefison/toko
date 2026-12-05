// Export of a conversation as Markdown or Org: the text, the image links and files, and the Markdown to Org lines.
import { describe, expect, it } from "vitest";
import { markdownToOrg, threadExport, type ThreadExportInput } from "./thread-export";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const JPEG = "data:image/jpeg;base64,/9j/4AAQ";

const INPUT: ThreadExportInput = {
  title: "Invoice total",
  boardName: "Billing",
  messages: [
    { role: "You", at: "2026-10-27T09:00:12.000Z", text: "Fix the **total**.", images: [PNG] },
    { role: "pi · impl-invoice", at: "2026-10-27T09:05:00.000Z", text: "Done. See `total.ts`.", images: [JPEG, PNG] },
  ],
};

describe("threadExport", () => {
  it("Markdown: title, board and date, one section per message, one image link per image", () => {
    const { text, files } = threadExport(INPUT, "md", "invoice-total");
    expect(text).toBe(
      [
        "# Invoice total",
        "Board: Billing · 2026-10-27T09:00Z",
        "## You · 2026-10-27T09:00Z",
        "Fix the **total**.",
        "![](invoice-total_images/1.png)",
        "## pi · impl-invoice · 2026-10-27T09:05Z",
        "Done. See `total.ts`.",
        "![](invoice-total_images/2.jpg)",
        "![](invoice-total_images/3.png)",
      ].join("\n\n") + "\n",
    );
    expect(files).toEqual([
      { path: "invoice-total_images/1.png", dataUrl: PNG },
      { path: "invoice-total_images/2.jpg", dataUrl: JPEG },
      { path: "invoice-total_images/3.png", dataUrl: PNG },
    ]);
  });

  it("Org: #+TITLE, one heading per message, the body in Org, file links; no board", () => {
    const { text } = threadExport({ ...INPUT, boardName: null }, "org", "t");
    expect(text).toBe(
      [
        "#+TITLE: Invoice total",
        "No board · 2026-10-27T09:00Z",
        "* You · 2026-10-27T09:00Z",
        "Fix the *total*.",
        "[[file:t_images/1.png]]",
        "* pi · impl-invoice · 2026-10-27T09:05Z",
        "Done. See ~total.ts~.",
        "[[file:t_images/2.jpg]]",
        "[[file:t_images/3.png]]",
      ].join("\n\n") + "\n",
    );
  });
});

describe("markdownToOrg", () => {
  it("headings one level down, code blocks untouched, quotes, inline marks, links and list bullets", () => {
    const markdown = [
      "# Plan",
      "## Steps",
      "* Read **the** *spec* and _notes_ at [docs](https://x.org/a_b_c).",
      "> Quoted **line**",
      "> second line",
      "```ts",
      "const a = **b** * c; // [x](y)",
      "```",
      "Use `a_b` here.",
    ].join("\n");
    expect(markdownToOrg(markdown)).toBe(
      [
        "** Plan",
        "*** Steps",
        "- Read *the* /spec/ and /notes/ at [[https://x.org/a_b_c][docs]].",
        "#+begin_quote",
        "Quoted *line*",
        "second line",
        "#+end_quote",
        "#+begin_src ts",
        "const a = **b** * c; // [x](y)",
        "#+end_src",
        "Use ~a_b~ here.",
      ].join("\n"),
    );
  });
});
