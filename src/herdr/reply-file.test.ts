import { describe, expect, it } from "vitest";
import { REPLY_HINT, replyFooter, withoutReplyFooter, withReplyFooter } from "./reply-file";

const OLD_FOOTER =
  "\n\nWhen you finish, write your final answer for the user to ~/.cache/toko/herdr/<send>/reply.md as Markdown. Only the answer, no log of your tools.";

describe("withoutReplyFooter", () => {
  it("removes the current footer and the older one-line footer (a send scheduled before an update)", () => {
    expect(withReplyFooter("Fix the bug").endsWith(`\n\n${REPLY_HINT}`)).toBe(true);
    expect(replyFooter("/tmp/s1")).toMatch(/^When you finish, write your final answer to the file \/tmp\/s1\/reply\.md\. /);
    expect(withoutReplyFooter(withReplyFooter("Fix the bug"))).toBe("Fix the bug");
    expect(withoutReplyFooter(`Fix the bug${OLD_FOOTER}`)).toBe("Fix the bug");
  });

  it("is null without a footer, or when the footer is not at the end", () => {
    expect(withoutReplyFooter("Fix the bug")).toBeNull();
    expect(withoutReplyFooter(`Fix the bug${OLD_FOOTER}\n\nMore text`)).toBeNull();
    expect(withoutReplyFooter(`${withReplyFooter("Fix the bug")}\n\nMore text`)).toBeNull();
  });
});
