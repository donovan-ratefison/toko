// Tests of the direct client (change direct-agents): the command line, the output parser on real outputs, the
// snapshot and the runs on the fake agent programs.
import { describe, expect, it } from "vitest";
import { HerdrCommandError, NO_DIRECT_PROGRAMS, type DirectAgent, type HerdrTarget } from "@/domain/herdr";
import { fetchHostState, promptAgent, readPane, sendAgentKeys, waitForAgent } from "@/herdr/client";
import { directCommand, directLive, directSession, directStatsOf, holdForTerminal, parseDirectOutput, subscribeDirectLive, terminalArgs } from "@/herdr/direct-client";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import { hostTarget, isDirectHost, isHerdr1Host } from "@/herdr/view";

// Copied from a real run on 2026-11-28: `claude -p --output-format json --resume <id>` (Claude Code 2.1.332), the
// prompt "What word did you reply with?" on stdin, in an empty folder.
const CLAUDE_OUTPUT =
  '{"duration_api_ms":4654,"stop_reason":"end_turn","session_id":"c3039ab9-3e40-4bfd-8ddb-4ef5ea3da250","total_cost_usd":0.3954572,"usage":{"input_tokens":4,"cache_creation_input_tokens":9461,"cache_read_input_tokens":20196,"output_tokens":4,"output_tokens_details":{"thinking_tokens":0},"server_tool_use":{"web_search_requests":0,"web_fetch_requests":0},"service_tier":"standard","cache_creation":{"ephemeral_1h_input_tokens":0,"ephemeral_5m_input_tokens":9461},"inference_geo":"global","iterations":[{"input_tokens":4,"output_tokens":4,"cache_read_input_tokens":20196,"cache_creation_input_tokens":9461,"cache_creation":{"ephemeral_5m_input_tokens":9461,"ephemeral_1h_input_tokens":0},"type":"message"}],"speed":"standard","fallback_credit":null},"modelUsage":{"claude-fable-5-2":{"inputTokens":6,"outputTokens":8,"thinkingTokens":0,"cacheReadInputTokens":20196,"cacheCreationInputTokens":39105,"cacheCreationEphemeral5mInputTokens":39105,"cacheCreationEphemeral1hInputTokens":0,"webSearchRequests":0,"costUSD":0.3954572,"contextWindow":1000000,"maxOutputTokens":128000,"canonicalModel":"claude-fable-5-2","provider":"firstParty","costBasis":"list"}},"permission_denials":[],"terminal_reason":"completed","fast_mode_state":"off","fast_mode_disabled_reason":"sdk_opt_in_required","subagent_stats":{"spawned":0,"requested":{"background":0,"foreground":0,"unset":0},"started_in_background":0,"max_depth":0,"spawned_by_subagents":0,"completed":0,"failed":0,"killed":{"parent":0,"user":0,"system":0},"refused":{"depth_limit":0,"concurrency_limit":0,"budget":0},"by_type":{}},"safety_stops":0,"is_error":false,"num_turns":1,"subtype":"success","api_error_status":null,"result":"OK","ttft_ms":2568,"type":"result","duration_ms":2599,"uuid":"c3d5af46-2a7c-4e50-bf42-bd1fd2a09ba5","ttft_stream_ms":2567,"time_to_request_ms":109,"first_content_frame_ms":2567,"queued_turn_count":0,"result_index":0}\n';

// Lines copied from a real run on 2026-11-28: `pi -p --mode json --session-id <id>` (pi 1.1.0), the same prompt
// (the message_update lines and the long system message lines are left out).
const PI_OUTPUT = [
  '{"type":"session","version":3,"id":"6b1f0a52-4c1e-4d8e-9a57-2f3e8c9d0a11","timestamp":"2026-11-28T17:29:37.637Z","cwd":"/tmp/toko-direct-pi"}',
  '{"type":"agent_start"}',
  '{"type":"turn_start"}',
  '{"type":"message_update","usage":{"input":3567,"output":20,"cacheRead":0,"cacheWrite":0,"reasoning":17,"totalTokens":3587,"cost":{"input":0.00053505,"output":0.000009999999999999999,"cacheRead":0,"cacheWrite":0,"total":0.00054505}},"assistantMessageEvent":{"type":"text_end","contentIndex":1,"content":"OK"}}',
  '{"type":"message_end","message":{"role":"assistant","content":[{"type":"thinking","thinking":"The user asked what word I replied with. My previous message was just \\"OK\\".","thinkingSignature":"reasoning_content"},{"type":"text","text":"OK"}],"api":"openai-completions","provider":"zai","model":"glm-5.3-flash","usage":{"input":3567,"output":20,"cacheRead":0,"cacheWrite":0,"reasoning":17,"totalTokens":3587,"cost":{"input":0.00053505,"output":0.000009999999999999999,"cacheRead":0,"cacheWrite":0,"total":0.00054505}},"stopReason":"stop","timestamp":1795886996337,"responseId":"20261129012957e9b0c47473ef4dab","rawStopReason":"stop","durationMs":1993,"thinkingLevel":"high"}}',
  '{"type":"turn_end","message":{"role":"assistant","content":[{"type":"text","text":"OK"}],"stopReason":"stop"},"toolResults":[]}',
  '{"type":"agent_settled","aborted":false}',
].join("\n");

const CLAUDE_STREAM = ["--output-format", "stream-json", "--verbose", "--include-partial-messages"];

describe("direct command line", () => {
  it("puts the options of Toko first, the session, then the arguments of the agent; never the prompt", () => {
    expect(directCommand("claude", null, [])).toEqual(["-p", ...CLAUDE_STREAM]);
    expect(directCommand("claude", "c3039ab9", ["--model", "opus"])).toEqual(["-p", ...CLAUDE_STREAM, "--resume", "c3039ab9", "--model", "opus"]);
    expect(directCommand("pi", null, ["--thinking", "high"])).toEqual(["-p", "--mode", "json", "--thinking", "high"]);
    expect(directCommand("pi", "6b1f0a52", [])).toEqual(["-p", "--mode", "json", "--session-id", "6b1f0a52"]);
  });

  it("puts the run options of the send after the session and before the arguments of the agent (lot I)", () => {
    expect(directCommand("claude", "c3039ab9", ["--add-dir", "~/x"], ["--model", "opus", "--permission-mode", "plan"])).toEqual([
      "-p",
      ...CLAUDE_STREAM,
      "--resume",
      "c3039ab9",
      "--model",
      "opus",
      "--permission-mode",
      "plan",
      "--add-dir",
      "~/x",
    ]);
    expect(directCommand("pi", null, [], ["--approve"])).toEqual(["-p", "--mode", "json", "--approve"]);
  });
});

describe("terminal command line (toko-el-parity)", () => {
  it("resumes the session and drops the print options of the agent arguments", () => {
    const args = ["-p", "--model", "opus", "--print", "--verbose", "--include-partial-messages", "--output-format", "json", "--mode=json", "--output-format=text", "--mode", "rpc", "--add-dir", "~/x"];
    expect(terminalArgs("claude", "s-1", args)).toEqual(["--resume", "s-1", "--model", "opus", "--add-dir", "~/x"]);
    expect(terminalArgs("pi", "s-2", [])).toEqual(["--session-id", "s-2"]);
  });
});

describe("direct output", () => {
  it("reads the reply and the session of a real claude run and of a real pi run, without the thinking", () => {
    expect(parseDirectOutput("claude", CLAUDE_OUTPUT)).toEqual({ text: "OK", sessionId: "c3039ab9-3e40-4bfd-8ddb-4ef5ea3da250", error: null });
    expect(parseDirectOutput("pi", PI_OUTPUT)).toEqual({ text: "OK", sessionId: "6b1f0a52-4c1e-4d8e-9a57-2f3e8c9d0a11", error: null });
  });

  it("gives the error of an error result, and no session id that is an option", () => {
    const claude = JSON.stringify({ type: "result", subtype: "success", is_error: true, result: "Invalid API key", session_id: "--x" });
    expect(parseDirectOutput("claude", claude)).toEqual({ text: "", sessionId: null, error: "Invalid API key" });
    const maxTurns = JSON.stringify({ type: "result", subtype: "error_max_turns", is_error: false, session_id: "s1" });
    expect(parseDirectOutput("claude", maxTurns)).toEqual({ text: "", sessionId: "s1", error: "error_max_turns" });
    const pi = [
      JSON.stringify({ type: "session", id: "s2" }),
      JSON.stringify({ type: "message_end", message: { role: "assistant", content: [], stopReason: "error", errorMessage: "No API key" } }),
    ].join("\n");
    expect(parseDirectOutput("pi", pi)).toEqual({ text: "", sessionId: "s2", error: "No API key" });
    expect(parseDirectOutput("pi", "not json")).toEqual({ text: "", sessionId: null, error: null });
  });

  it("pi: a last message with only a front matter gets the answer of the messages before it", () => {
    const end = (role: string, ...texts: string[]) =>
      JSON.stringify({ type: "message_end", message: { role, content: texts.map((text) => ({ type: "text", text })), stopReason: "stop" } });
    const pi = [end("user", "Hi"), end("assistant", "It is a board."), end("assistant"), end("assistant", "---\ntitle: T\n---")].join("\n");
    expect(parseDirectOutput("pi", pi).text).toBe("---\ntitle: T\n---\n\nIt is a board.");
  });
});

describe("direct host", () => {
  const agent: DirectAgent = { id: "agent-1", name: "Docs", kind: "pi", args: ["--thinking", "low"], cwd: "~/dev", sessionId: null };
  const settings = { ...DEFAULT_HERDR_SETTINGS, direct: { enabled: true, agents: [agent] } };
  const programs = { ...NO_DIRECT_PROGRAMS, pi: "/usr/local/bin/pi" };

  it("has a target with the agents and no layout", () => {
    expect(isDirectHost("direct:@local") && !isHerdr1Host("direct:@local") && isHerdr1Host("local")).toBe(true);
    expect(hostTarget("direct:@local", settings, null, null, programs)).toEqual({
      kind: "direct",
      sshTarget: null,
      program: "",
      machine: null,
      direct: { agents: [agent], programs },
    });
  });

  it("runs the agent with the prompt on stdin in its folder, is working during the run, and keeps the output and the session", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 20 });
    const target = hostTarget("direct:@local", settings, null, null, programs) as HerdrTarget;
    const prompt = promptAgent(transport, target, agent.id, "-rm -rf\u0007 now", { wait: true, jobId: "send-1" });
    const working = await fetchHostState(transport, target, undefined);
    expect(working.kind === "live" && working.snapshot.panes).toMatchObject([{ id: agent.id, agent: "pi", label: "Docs", status: "working", cwd: "~/dev" }]);
    // A second run of a working agent is refused.
    await expect(promptAgent(transport, target, agent.id, "again", { wait: false })).rejects.toMatchObject({ code: "agent_working" });
    await prompt;
    expect(transport.control.direct.runs()).toEqual([
      { program: "/usr/local/bin/pi", args: ["-p", "--mode", "json", "--thinking", "low"], input: "-rm -rf now", cwd: "~/dev" },
    ]);
    expect(await readPane(transport, target, agent.id, 10, "visible")).toBe("Reply from pi: -rm -rf now");
    expect(directSession(agent)).toBe("fake-session-1");
    const idle = await fetchHostState(transport, target, undefined);
    expect(idle.kind === "live" && idle.snapshot.panes[0]?.status).toBe("idle");
    // The next run resumes the session.
    await promptAgent(transport, target, agent.id, "next", { wait: true });
    expect(transport.control.direct.runs()[1]?.args).toEqual(["-p", "--mode", "json", "--session-id", "fake-session-1", "--thinking", "low"]);
  });

  it("gives the answer so far while the run works (readPane too), then the output and the statistics of the run (lot H)", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 200 });
    const live = { ...agent, id: "agent-4" };
    const target: HerdrTarget = { kind: "direct", sshTarget: null, program: "", direct: { agents: [live], programs } };
    const texts: string[] = [];
    const unsubscribe = subscribeDirectLive(() => texts.push(directLive(live.id)?.text ?? "(end)"));
    const before = Date.now();
    const run = promptAgent(transport, target, live.id, "Fix the total", { wait: true });
    expect(directLive(live.id)).toEqual({ text: "", startedAt: expect.any(Number) });
    expect(directLive(live.id)?.startedAt).toBeGreaterThanOrEqual(before);
    for (let i = 0; i < 100 && !(directLive(live.id)?.text ?? "").includes("Reply from"); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(directLive(live.id)?.text).toMatch(/^› Ran make test\nReply from /);
    expect(await readPane(transport, target, live.id, 10, "visible")).toBe(directLive(live.id)?.text);
    await run;
    unsubscribe();
    expect(directLive(live.id)).toBeNull();
    expect(texts.at(-2)).toBe("› Ran make test\nReply from pi: Fix the total");
    expect(texts.at(-1)).toBe("(end)");
    expect(await readPane(transport, target, live.id, 10, "visible")).toBe("Reply from pi: Fix the total");
    expect(directStatsOf(live.id)).toEqual({ model: "fake-pi-1", durationMs: expect.any(Number), inputTokens: 2500, outputTokens: 500, cacheTokens: 1000, costUsd: 0.005 });
    expect(directStatsOf("other")).toBeNull();
  });

  it("holds the agent while its terminal is open: working, no run, no second terminal; then idle on the session", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    const held = { ...agent, id: "agent-3" };
    const target: HerdrTarget = { kind: "direct", sshTarget: null, program: "", direct: { agents: [held], programs } };
    let close = () => {};
    const open = holdForTerminal(held, "s-9", () => new Promise<void>((resolve) => (close = resolve)));
    const working = await fetchHostState(transport, target, undefined);
    expect(working.kind === "live" && working.snapshot.panes[0]?.status).toBe("working");
    await expect(promptAgent(transport, target, held.id, "x", { wait: true })).rejects.toMatchObject({ code: "agent_working" });
    await expect(holdForTerminal(held, "s-9", async () => {})).rejects.toThrow("The terminal of Docs is already open.");
    close();
    await open;
    const idle = await fetchHostState(transport, target, undefined);
    expect(idle.kind === "live" && idle.snapshot.panes[0]?.status).toBe("idle");
    expect(directSession(held)).toBe("s-9");
  });

  it("fails a run with an error result, a missing program, and Esc gives Stopped", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 5000 });
    const other = { ...agent, id: "agent-2" };
    const target: HerdrTarget = { kind: "direct", sshTarget: null, program: "", direct: { agents: [other], programs } };
    const run = promptAgent(transport, target, other.id, "long task", { wait: true, jobId: "send-2" });
    await sendAgentKeys(transport, target, other.id, ["esc"]);
    await expect(run).rejects.toEqual(new HerdrCommandError("stopped", "Stopped"));
    expect(await readPane(transport, target, other.id, 10, "visible")).toBe("Stopped");
    await waitForAgent(transport, target, other.id, "x");
    transport.control.setReplyDelay(0);
    transport.control.direct.setError("No API key");
    await expect(promptAgent(transport, target, other.id, "x", { wait: true })).rejects.toMatchObject({ code: "run_failed", message: "No API key" });
    expect(await readPane(transport, target, other.id, 10, "visible")).toBe("No API key");
    const noPi: HerdrTarget = { ...target, direct: { agents: [other], programs: NO_DIRECT_PROGRAMS } };
    await expect(promptAgent(transport, noPi, other.id, "x", { wait: true })).rejects.toMatchObject({ code: "program_not_found" });
    await expect(promptAgent(transport, target, "gone", "x", { wait: true })).rejects.toMatchObject({ code: "pane_not_found" });
  });
});
