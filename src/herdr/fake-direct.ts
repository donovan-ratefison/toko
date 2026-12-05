// Fake agent programs of the direct agents (change direct-agents), for the browser build, the e2e specs and the
// tests. createFakeHerdrTransport sends each exec of a target of kind "direct" here. It answers as claude
// (`-p --output-format stream-json`) and pi (`-p --mode json`) do: the reply is "Reply from <kind>: <start of the
// input>". Lot H: the output is the stream of the agent (as scripts/fake-agent.sh of toko.el): a tool use, the text
// deltas of the reply and the usage. Its lines go to onLine over the reply delay. A run without --resume or
// --session-id gets a new session "fake-session-<n>". cancel(jobId) kills a run.
import { REPLY_HINT } from "@/herdr/reply-file";
import { HerdrTransportError, type DirectPrograms, type HerdrExecOptions, type HerdrExecResult, type HerdrTarget, type SessionText } from "@/domain/herdr";

export interface FakeDirectRun {
  program: string;
  args: string[];
  input: string;
  cwd: string | null;
}

/** Control of the fake agent programs, for the tests and the e2e specs (window.__tokoHerdrFake.direct). */
export interface FakeDirectControl {
  /** The runs, oldest first. */
  runs(): FakeDirectRun[];
  /** The programs that locateDirect finds. Default: both. */
  setPrograms(programs: DirectPrograms): void;
  /** A text: the next runs end with this error result. Null: they reply. */
  setError(message: string | null): void;
  /** A script: the next claude runs use its tool uses, its Markdown text and its model (the showcase videos). Null:
   * the echo reply. */
  setReply(script: FakeDirectScript | null): void;
  reset(): void;
}

export interface FakeDirectScript {
  text: string;
  model: string;
  tools: { name: string; input: Record<string, string> }[];
}

const ALL_PROGRAMS: DirectPrograms = { claude: "/usr/local/bin/claude", pi: "/usr/local/bin/pi" };

export function createFakeDirect(options: { replyDelayMs: () => number }) {
  let runs: FakeDirectRun[] = [];
  let programs = ALL_PROGRAMS;
  let error: string | null = null;
  let scripted: FakeDirectScript | null = null;
  let sessions = 0;
  const jobs = new Map<string, () => void>();

  function output(kind: "claude" | "pi", args: string[], input: string): string {
    const flag = args.indexOf(kind === "claude" ? "--resume" : "--session-id");
    const session = flag >= 0 ? (args[flag + 1] ?? "") : `fake-session-${++sessions}`;
    // The reply instructions of Toko (REPLY_HINT) are not part of the echo.
    const prompt = input.split(`\n\n${REPLY_HINT}`)[0] ?? "";
    const reply = scripted?.text ?? `Reply from ${kind}: ${prompt.replace(/\s+/g, " ").trim().slice(0, 60)}`;
    // One text delta per word of the reply.
    const words = reply.split(/(?<= )/);
    let lines: object[];
    if (kind === "claude") {
      const result = { type: "result", subtype: error === null ? "success" : "error_during_execution", is_error: error !== null, result: error ?? reply, session_id: session };
      lines = [{ type: "system", subtype: "init", session_id: session, model: scripted?.model ?? "claude-fake-1" }];
      if (error === null) {
        const tools = scripted?.tools ?? [{ name: "Read", input: { file_path: "/home/me/project/src/reply.ts" } }];
        lines.push(
          ...tools.map((tool, index) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id: `t${index + 1}`, ...tool }] }, session_id: session })),
          { type: "stream_event", event: { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, session_id: session },
          ...words.map((text) => ({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }, session_id: session })),
          { type: "assistant", message: { role: "assistant", content: [{ type: "text", text: reply }] }, session_id: session },
        );
        Object.assign(result, {
          duration_ms: 38400,
          total_cost_usd: 0.0412,
          usage: { input_tokens: 9800, output_tokens: 2300, cache_creation_input_tokens: 1200, cache_read_input_tokens: 40000 },
        });
      }
      lines.push(result);
    } else if (error !== null) {
      const message = { role: "assistant", content: [{ type: "text", text: "" }], stopReason: "error", errorMessage: error };
      lines = [{ type: "session", id: session }, { type: "agent_start" }, { type: "message_end", message }, { type: "agent_end" }];
    } else {
      const usage = (input: number, output: number, total: number) => ({ input, output, cacheRead: 500, cacheWrite: 0, totalTokens: input + output + 500, cost: { total } });
      lines = [
        { type: "session", id: session },
        { type: "agent_start" },
        { type: "tool_execution_start", toolCallId: "c1", toolName: "bash", args: { command: "make test" } },
        { type: "tool_execution_end", toolCallId: "c1", toolName: "bash", result: { content: [] }, isError: false },
        { type: "message_end", message: { role: "assistant", content: [{ type: "toolCall", id: "c1", name: "bash" }], model: "fake-pi-1", usage: usage(1000, 200, 0.002), stopReason: "toolUse" } },
        { type: "message_update", assistantMessageEvent: { type: "text_start", contentIndex: 0 } },
        ...words.map((delta) => ({ type: "message_update", assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta } })),
        { type: "message_end", message: { role: "assistant", content: [{ type: "text", text: reply }], model: "fake-pi-1", usage: usage(1500, 300, 0.003), stopReason: "stop" } },
        { type: "agent_end" },
      ];
    }
    return lines.map((line) => JSON.stringify(line)).join("\n") + "\n";
  }

  async function exec(target: HerdrTarget, args: string[], execOptions: HerdrExecOptions): Promise<HerdrExecResult> {
    const kind = target.program.split("/").at(-1);
    if (kind !== "claude" && kind !== "pi") throw new HerdrTransportError("invalid-program", `${target.program} is not the claude or pi program`);
    if (programs[kind] === null) throw new HerdrTransportError("program-not-found", `${target.program} was not found`);
    if (!execOptions.cwd) throw new HerdrTransportError("invalid-target", "a direct agent needs a working folder");
    const input = execOptions.input ?? "";
    runs.push({ program: target.program, args: [...args], input, cwd: execOptions.cwd });
    const stdout = output(kind, args, input);
    // The lines go to onLine one at a time over the reply delay, the last one at its end.
    const lines = stdout.split("\n").filter((line) => line !== "");
    const pause = options.replyDelayMs() / lines.length;
    await new Promise<void>((resolve, reject) => {
      const next = () => {
        execOptions.onLine?.(lines.shift() as string);
        if (lines.length === 0) resolve();
        else timer = setTimeout(next, pause);
      };
      let timer = setTimeout(next, pause);
      if (execOptions.jobId) {
        jobs.set(execOptions.jobId, () => {
          clearTimeout(timer);
          reject(new HerdrTransportError("cancelled", "the run was stopped"));
        });
      }
    }).finally(() => {
      if (execOptions.jobId) jobs.delete(execOptions.jobId);
    });
    return { code: error === null ? 0 : 1, stdout, stderr: "" };
  }

  const control: FakeDirectControl = {
    runs: () => runs.map((run) => ({ ...run, args: [...run.args] })),
    setPrograms: (next) => {
      programs = next;
    },
    setError: (message) => {
      error = message;
    },
    setReply: (script) => {
      scripted = script;
    },
    reset: () => {
      runs = [];
      programs = ALL_PROGRAMS;
      error = null;
      scripted = null;
      sessions = 0;
    },
  };

  return {
    control,
    exec,
    cancel: (jobId: string) => jobs.get(jobId)?.(),
    locate: async (): Promise<DirectPrograms> => ({ ...programs }),
    /** The fake terminal (change toko-el-parity): it ends after 500 ms. */
    openTerminal: () => new Promise<void>((resolve) => setTimeout(resolve, 500)),
    /** The fake agents keep no session file. */
    readSession: async (): Promise<SessionText | null> => null,
  };
}
