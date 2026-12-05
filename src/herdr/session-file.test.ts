// Tests of the exchanges of a session file (change toko-el-parity). The fixtures have the format of real files of
// claude (~/.claude/projects) and pi (~/.pi/agent/sessions), with new short texts.
import { describe, expect, it } from "vitest";
import { sessionExchanges } from "@/herdr/session-file";

const lines = (...entries: unknown[]): string => entries.map((entry) => (typeof entry === "string" ? entry : JSON.stringify(entry))).join("\n");
const user = (content: unknown, extra: object = {}) => ({ type: "user", ...extra, message: { role: "user", content } });
const assistant = (...content: object[]) => ({ type: "assistant", message: { role: "assistant", content } });
const text = (value: string) => ({ type: "text", text: value });
const toolUse = { type: "tool_use", id: "toolu_1", name: "Bash", input: { command: "pnpm test" } };

const CLAUDE = lines(
  { type: "mode", sessionId: "s-1" },
  user("<local-command-caveat>Caveat: local commands.</local-command-caveat>", { isMeta: true }),
  user("<command-name>/clear</command-name>"),
  assistant(text("Nothing to answer here: the command is not a prompt.")),
  user("Rename the total field."),
  assistant({ type: "thinking", thinking: "Find the field first." }),
  assistant(text("I look for the field."), toolUse),
  user([{ type: "tool_result", tool_use_id: "toolu_1", content: "src/invoice.ts" }], { toolUseResult: { stdout: "src/invoice.ts" } }),
  { type: "api-request-blob", message: { role: "user", content: [text("Not a prompt.")] } },
  user("A prompt of a subagent.", { isSidechain: true }),
  assistant(text("The field is now total_due.")),
  "{not json",
  user("Run the tests."),
  assistant(text("All 12 tests pass."), toolUse),
  assistant(text("---\ntitle: Tests pass\nstatus: done\n---")),
  user("Stop there."),
  assistant(toolUse),
  user("[Request interrupted by user]"),
  user("/exit"),
);

const PI = lines(
  { type: "session", version: 3, id: "p-1", timestamp: "2026-12-04T10:00:00.000Z", cwd: "/tmp/toko" },
  { type: "model_change", id: "m1", parentId: null, provider: "zai", modelId: "glm" },
  { type: "message", id: "a", parentId: null, message: { role: "system", content: "You are pi." } },
  { type: "message", id: "b", parentId: "a", message: { role: "user", content: [text("List the open tasks.")] } },
  { type: "message", id: "c", parentId: "b", message: { role: "assistant", content: [{ type: "thinking", thinking: "Read the file." }, { type: "toolCall", id: "t1", name: "read" }] } },
  { type: "message", id: "d", parentId: "c", message: { role: "toolResult", content: [text("tasks.md: 2 open")] } },
  { type: "message", id: "e", parentId: "d", message: { role: "assistant", content: [text("Two tasks are open.")] } },
  { type: "message", id: "f", parentId: "e", message: { role: "user", content: "Close the first one." } },
  { type: "message", id: "g", parentId: "f", message: { role: "assistant", content: [text("Done."), text("One task is open now.")] } },
);

describe("sessionExchanges", () => {
  it("claude: skips meta, sidechain, tool results, other entries, bad lines and commands; the answer is after the last tool use", () => {
    expect(sessionExchanges("claude", CLAUDE)).toEqual([
      { prompt: "Rename the total field.", answer: "The field is now total_due." },
      // Only a front matter after the tool use: the text before it comes back, after the front matter.
      { prompt: "Run the tests.", answer: "---\ntitle: Tests pass\nstatus: done\n---\n\nAll 12 tests pass." },
    ]);
  });

  it("pi: the message entries, with the string content and the text parts joined by a blank line", () => {
    expect(sessionExchanges("pi", PI)).toEqual([
      { prompt: "List the open tasks.", answer: "Two tasks are open." },
      { prompt: "Close the first one.", answer: "Done.\n\nOne task is open now." },
    ]);
  });

  it("gives no exchange for an empty text or the entries of the other kind", () => {
    expect(sessionExchanges("claude", "")).toEqual([]);
    expect(sessionExchanges("claude", PI)).toEqual([]);
  });
});
