// Tests of the stream of a direct run (change toko-el-parity-lot5, lot H): the tool lines, the live text, the
// statistics and their label, on the stream formats of claude and pi (scripts/fake-agent.sh and
// test/toko-send-test.el of toko.el).
import { describe, expect, it } from "vitest";
import { parseDirectOutput } from "@/herdr/direct-client";
import { directStats, jsonLines, liveText, statsLabel, toolLine } from "@/herdr/direct-stream";

const S = "c3039ab9-3e40-4bfd-8ddb-4ef5ea3da250";

// The shape of `claude -p --output-format stream-json --verbose --include-partial-messages` (system, stream_event,
// assistant, user, result), as scripts/fake-agent.sh of toko.el.
const CLAUDE_STREAM = [
  `{"type":"system","subtype":"init","cwd":"/tmp/project","session_id":"${S}","tools":["Read","Bash"],"model":"claude-opus-5-5","permissionMode":"default"}`,
  `{"type":"stream_event","event":{"type":"message_start","message":{"id":"m1","role":"assistant","content":[]}},"session_id":"${S}"}`,
  `{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"t1","name":"Read","input":{"file_path":"/tmp/project/src/parser.el"}}]},"session_id":"${S}"}`,
  `{"type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"t1","content":"(defun parse ())"}]},"session_id":"${S}"}`,
  `{"type":"assistant","message":{"role":"assistant","content":[{"type":"tool_use","id":"t2","name":"Bash","input":{"command":"make test"}}]},"session_id":"${S}"}`,
  `{"type":"stream_event","event":{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}},"session_id":"${S}"}`,
  `{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"## Plan\\n"}},"session_id":"${S}"}`,
  `{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Tests pass."}},"session_id":"${S}"}`,
  `{"type":"stream_event","event":{"type":"content_block_stop","index":0},"session_id":"${S}"}`,
  `{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"## Plan\\nTests pass."}]},"session_id":"${S}"}`,
  `{"type":"result","subtype":"success","is_error":false,"duration_ms":38400,"num_turns":3,"result":"## Plan\\nTests pass.","session_id":"${S}","total_cost_usd":0.0412,"usage":{"input_tokens":9800,"output_tokens":2300,"cache_creation_input_tokens":1200,"cache_read_input_tokens":40000}}`,
].join("\n");

// The shape of `pi -p --mode json`, as scripts/fake-agent.sh of toko.el.
const PI_STREAM = [
  '{"type":"session","version":3,"id":"6b1f0a52"}',
  '{"type":"agent_start"}',
  '{"type":"tool_execution_start","toolCallId":"c1","toolName":"read","args":{"path":"src/parser.el"}}',
  '{"type":"tool_execution_end","toolCallId":"c1","toolName":"read","result":{"content":[]},"isError":false}',
  '{"type":"message_end","message":{"role":"assistant","content":[{"type":"toolCall","id":"c1","name":"read"}],"model":"fake-pi-1","usage":{"input":1000,"output":200,"cacheRead":500,"cacheWrite":0,"totalTokens":1700,"cost":{"total":0.002}},"stopReason":"toolUse"}}',
  '{"type":"tool_execution_start","toolCallId":"c2","toolName":"bash","args":{"command":"make test"}}',
  '{"type":"message_update","assistantMessageEvent":{"type":"text_start","contentIndex":0}}',
  '{"type":"message_update","assistantMessageEvent":{"type":"text_delta","contentIndex":0,"delta":"All "}}',
  '{"type":"message_update","assistantMessageEvent":{"type":"text_delta","contentIndex":0,"delta":"good."}}',
  '{"type":"message_end","message":{"role":"assistant","content":[{"type":"text","text":"All good."}],"model":"fake-pi-1","usage":{"input":1500,"output":300,"cacheRead":800,"cacheWrite":100,"totalTokens":2700,"cost":{"total":0.003}},"stopReason":"stop"}}',
].join("\n");

describe("toolLine", () => {
  it("gives the verb and the first line of the value; a file name without its folder; an unknown tool its name", () => {
    expect(toolLine("Read", { file_path: "/a/b/toko-agent.el" })).toBe("› Read toko-agent.el");
    expect(toolLine("edit", { path: "src/README.md" })).toBe("› Edited README.md");
    expect(toolLine("Bash", { command: "make test\nmake check" })).toBe("› Ran make test");
    expect(toolLine("Grep", { pattern: "defun" })).toBe("› Searched defun");
    expect(toolLine("mcp__x__y", { a: "b" })).toBe("› mcp__x__y");
    expect(toolLine("Write", null)).toBe("› Wrote");
    expect(toolLine("TodoWrite", { todos: [] })).toBe("› Updated the plan");
    expect(toolLine("Bash", { command: "x".repeat(100) })).toBe(`› Ran ${"x".repeat(57)}...`);
    expect(toolLine("Bash", { command: "x".repeat(100) })).toHaveLength(66);
  });
});

describe("liveText", () => {
  it("claude: the tool lines, then the text deltas after a blank line", () => {
    expect(liveText("claude", jsonLines(CLAUDE_STREAM))).toBe("› Read parser.el\n› Ran make test\n## Plan\nTests pass.");
    const block = (text: string) => ({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text } } });
    const start = { type: "stream_event", event: { type: "content_block_start", content_block: { type: "text" } } };
    expect(liveText("claude", [block("One."), start, block("Two.")])).toBe("One.\n\nTwo.");
    // A tool line starts on a new line.
    expect(liveText("claude", [{ type: "assistant", message: { content: [{ type: "tool_use", name: "Glob", input: { pattern: "*.ts" } }] } }], "Text")).toBe(
      "Text\n› Listed *.ts\n",
    );
  });

  it("pi: the tool executions and the text deltas; it goes on from the text before", () => {
    expect(liveText("pi", jsonLines(PI_STREAM))).toBe("› Read parser.el\n› Ran make test\nAll good.");
    const events = jsonLines(PI_STREAM);
    const half = liveText("pi", events.slice(0, 7));
    expect(liveText("pi", events.slice(7), half)).toBe("› Read parser.el\n› Ran make test\nAll good.");
  });
});

describe("stream output", () => {
  it("parseDirectOutput reads the reply and the session of the claude stream", () => {
    expect(parseDirectOutput("claude", CLAUDE_STREAM)).toEqual({ text: "## Plan\nTests pass.", sessionId: S, error: null });
    expect(parseDirectOutput("pi", PI_STREAM)).toEqual({ text: "All good.", sessionId: "6b1f0a52", error: null });
  });
});

describe("directStats", () => {
  it("claude: the last result and the model of the system event", () => {
    expect(directStats("claude", CLAUDE_STREAM, 40_000)).toEqual({
      model: "claude-opus-5-5",
      durationMs: 38400,
      inputTokens: 9800,
      outputTokens: 2300,
      cacheTokens: 41200,
      costUsd: 0.0412,
    });
  });

  it("pi: the sums of the usage of the assistant messages, the model of the last one, the time of the run", () => {
    expect(directStats("pi", PI_STREAM, 2345.6)).toEqual({
      model: "fake-pi-1",
      durationMs: 2346,
      inputTokens: 2500,
      outputTokens: 500,
      cacheTokens: 1400,
      costUsd: 0.005,
    });
  });

  it("no value from the agent: null, and the duration is the time of the run", () => {
    expect(directStats("pi", '{"type":"session","id":"s"}', 1200)).toEqual({
      model: null,
      durationMs: 1200,
      inputTokens: null,
      outputTokens: null,
      cacheTokens: null,
      costUsd: null,
    });
    expect(directStats("claude", "not json", 5)).toMatchObject({ model: null, durationMs: 5, costUsd: null });
  });
});

describe("statsLabel", () => {
  const empty = { model: null, durationMs: null, inputTokens: null, outputTokens: null, cacheTokens: null, costUsd: null };

  it("gives the model, the time, the tokens and the cost; a part without a value is left out", () => {
    expect(statsLabel({ ...empty, model: "opus", durationMs: 38400, inputTokens: 9800, outputTokens: 2300, costUsd: 0.0412 })).toBe(
      "opus · 38 s · 12k tokens · $0.04",
    );
    expect(statsLabel({ ...empty, durationMs: 125000, inputTokens: 1000, outputTokens: 200, costUsd: 0.004 })).toBe("2 min 5 s · 1.2k tokens · <$0.01");
    expect(statsLabel({ ...empty, model: "m", outputTokens: 850, costUsd: 0 })).toBe("m · 850 tokens · $0.00");
    expect(statsLabel({ ...empty, inputTokens: 1000 })).toBe("1k tokens");
    expect(statsLabel({ ...empty, inputTokens: 9960 })).toBe("10k tokens");
    expect(statsLabel(empty)).toBe("");
    expect(statsLabel(null)).toBe("");
  });
});
