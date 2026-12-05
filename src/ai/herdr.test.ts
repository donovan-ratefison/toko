// Tests of the Herdr provider (H40, H41) on the fake Herdr.
import { describe, expect, it, vi } from "vitest";
import type { AIRequest } from "@/ai/types";
import type { HerdrExecResult, HerdrSnapshot, HerdrTarget } from "@/domain/herdr";
import { fetchHostState } from "@/herdr/client";
import { createFakeHerdrTransport, type FakeHerdrTransport } from "@/herdr/fake-transport";
import { createHerdrProvider, type HerdrProviderOptions, type HerdrRunError } from "./herdr";

const target: HerdrTarget = { sshTarget: null, program: "herdr" };
const ROBOTS_DIR = "/home/me/.cache/toko/herdr/robots";
const START_BLOCKED =
  "The agent asks a question at start (for example: trust this folder). Answer it in Herdr, then run the robot again.";

async function snapshotOf(transport: FakeHerdrTransport): Promise<HerdrSnapshot> {
  const state = await fetchHostState(transport, target, undefined);
  if (state.kind !== "live") throw new Error(`host is ${state.kind}`);
  return state.snapshot;
}

function request(output: "text" | "plan" = "text", signal = new AbortController().signal): AIRequest {
  return { provider: "herdr", model: "claude", system: "Be short.", user: "Summarize the cards.", signal, output };
}

const failed = (code: string): HerdrExecResult => ({ code: 1, stdout: JSON.stringify({ error: { code, message: code } }), stderr: "" });

async function setup(options: Partial<HerdrProviderOptions> & { replyDelayMs?: number } = {}) {
  const { replyDelayMs = 0, ...rest } = options;
  const transport = createFakeHerdrTransport({ replyDelayMs });
  // The fake exec before the spy: a test can change one command and keep the others.
  const real = transport.exec.bind(transport);
  const exec = vi.spyOn(transport, "exec");
  const make = async (more: Partial<HerdrProviderOptions> = {}) =>
    createHerdrProvider({
      transport,
      target,
      snapshot: await snapshotOf(transport),
      kind: "claude",
      args: ["--dangerously-skip-permissions"],
      folder: null,
      robotName: "Weekly review",
      ...rest,
      ...more,
    });
  const provider = await make();
  const calls = (group: string, verb: string) => exec.mock.calls.map((call) => call[1]).filter((a) => a[0] === group && a[1] === verb);
  const robotTab = async () => (await snapshotOf(transport)).tabs.find((t) => t.label === "Weekly review");
  const runError = async (output: "text" | "plan" = "text") => (await provider.run(request(output), () => {}).catch((e: unknown) => e)) as HerdrRunError;
  return { transport, real, exec, make, provider, calls, robotTab, runError };
}

describe("createHerdrProvider", () => {
  it("runs a text robot in the fixed folder robots: task.md, a new agent with the job id of the run, result.md, its own tab that closes", async () => {
    const { transport, exec, provider, calls, robotTab } = await setup();
    const chunks: string[] = [];
    const result = await provider.run(request(), (delta) => chunks.push(delta));

    expect(provider.id).toBe("herdr");
    expect(chunks).toEqual(["Running on claude in Herdr..."]);
    expect(result.text).toMatch(/^Answer from toko-weekly-review-\w{6} in a file\.$/);
    expect(result.usage).toEqual({ inputTokens: 0, outputTokens: 0, costUsd: null });
    expect(await robotTab()).toBeUndefined();

    expect(calls("workspace", "create")[0]).toEqual(expect.arrayContaining(["--label", "Toko robots"]));
    const start = calls("agent", "start")[0];
    expect(start.slice(0, 4)).toEqual(["agent", "start", expect.stringMatching(/^toko-weekly-review-\w{6}$/), "--kind"]);
    expect(start.slice(-2)).toEqual(["--", "--dangerously-skip-permissions"]);

    const task = transport.control.writtenFiles().find((f) => f.path.endsWith("/task.md"));
    expect(task?.path).toMatch(/^\/home\/me\/\.cache\/toko\/herdr\/[\w-]+\/task\.md$/);
    expect(atob(task?.data ?? "")).toBe("Be short.\n\n---\n\nSummarize the cards.\n");
    const dir = task?.path.replace("/task.md", "");
    const prompt = calls("agent", "prompt")[0][3];
    expect(prompt).toContain(`Read the task in ${dir}/task.md and do it. Write only your final answer to ${dir}/result.md.`);

    // M5: an isolated run works in the fixed folder robots, with its README.md.
    const readme = transport.control.writtenFiles().find((f) => f.path === `${ROBOTS_DIR}/README.md`);
    expect(atob(readme?.data ?? "")).toBe("Toko starts its robot agents in this folder.\n");
    expect(calls("workspace", "create")[0]).toEqual(expect.arrayContaining(["--cwd", ROBOTS_DIR]));
    expect(prompt).not.toContain(`${ROBOTS_DIR}/task.md`);
    // m9: the agent start has the job id of the run, so that an abort stops it.
    const jobOf = (verb: string) => exec.mock.calls.find((call) => call[1][0] === "agent" && call[1][1] === verb)?.[2]?.jobId;
    expect(jobOf("start")).toBeDefined();
    expect(jobOf("start")).toBe(jobOf("prompt"));
    // A new workspace Toko robots gives its own tab to the run, and closes with it.
    expect(calls("workspace", "create")).toHaveLength(1);
    expect(calls("tab", "create")).toHaveLength(0);
    expect(calls("tab", "rename")[0]).toContain("Weekly review");
    expect((await snapshotOf(transport)).workspaces.some((w) => w.label === "Toko robots")).toBe(false);
  });

  it("M5: a start that Herdr gives as agent_not_ready fails with the start message and keeps the tab", async () => {
    const { exec, real, robotTab, runError } = await setup();
    exec.mockImplementation(async (t, args, o) => (args[0] === "agent" && args[1] === "start" ? failed("agent_not_ready") : real(t, args, o)));
    const error = await runError();
    expect(error.message).toBe(START_BLOCKED);
    expect(await robotTab()).toBeDefined();
    await error.closeAgent?.();
    expect(await robotTab()).toBeUndefined();
  });

  it("M5: an agent that is blocked just after its start fails with the start message", async () => {
    const { transport, exec, real, calls, robotTab, runError } = await setup();
    exec.mockImplementation(async (t, args, o) => {
      const result = await real(t, args, o);
      if (args[0] === "agent" && args[1] === "start") transport.control.setStatus(null, args[args.indexOf("--pane") + 1], "blocked");
      return result;
    });
    const error = await runError();
    expect(error.message).toBe(START_BLOCKED);
    expect(calls("agent", "prompt")).toHaveLength(0);
    expect(await robotTab()).toBeDefined();
  });

  it("runs a plan robot: the JSON of result.json", async () => {
    const { transport, provider, calls } = await setup();
    transport.control.setPlanAnswer('{"summary":"Two cards","actions":[]}');
    const result = await provider.run(request("plan"), () => {});
    expect(result.text).toBe('{"summary":"Two cards","actions":[]}');
    expect(calls("agent", "prompt")).toHaveLength(1);
    expect(calls("agent", "prompt")[0][3]).toContain("result.json. Do not change any other file.");
    expect(calls("agent", "prompt")[0][3]).toContain("The file must contain one JSON object, the shape is in the task.");
  });

  it("asks once again for an invalid result.json", async () => {
    const { transport, provider, calls, robotTab } = await setup();
    transport.control.setAnswerFiles("invalid-once");
    const result = await provider.run(request("plan"), () => {});
    expect(result.text).toBe('{"summary":"Fake plan","actions":[]}');
    const prompts = calls("agent", "prompt");
    expect(prompts).toHaveLength(2);
    expect(prompts[1][3]).toMatch(/\/result\.json is missing or not valid JSON: .+\. Write it again\.$/);
    expect(await robotTab()).toBeUndefined();
  });

  it("fails a plan without result.json, or m7 with a result.json that is not one JSON object, after the repair; keeps the tab, closeAgent closes it", async () => {
    const notObject = await setup();
    notObject.transport.control.setPlanAnswer("[]");
    expect((await notObject.runError("plan")).message).toBe("The agent wrote no answer to result.json.");
    expect(notObject.calls("agent", "prompt")[1][3]).toContain("is missing or not valid JSON: it is not one JSON object. Write it again.");

    const { transport, calls, robotTab, runError } = await setup();
    transport.control.setAnswerFiles("skip");
    const error = await runError("plan");
    expect(error.message).toBe("The agent wrote no answer to result.json.");
    expect(calls("agent", "prompt")).toHaveLength(2);
    expect(await robotTab()).toBeDefined();
    await error.closeAgent?.();
    expect(await robotTab()).toBeUndefined();
  });

  it("uses the screen text when result.md is missing or can not be read, and repairs a plan that can not be read", async () => {
    const { transport, provider } = await setup();
    transport.control.setAnswerFiles("skip");
    const result = await provider.run(request(), () => {});
    expect(result.text).toMatch(/^Reply from toko-weekly-review-\w{6}: Read the task in/);
    expect(result.text).not.toContain("$ cd");
    // m8: a read error gives the screen text for a text robot and the repair for a plan.
    const text = await setup();
    vi.spyOn(text.transport, "readFile").mockRejectedValue(new Error("too large"));
    expect((await text.provider.run(request(), () => {})).text).toMatch(/^Reply from toko-weekly-review-\w{6}:/);

    const plan = await setup();
    vi.spyOn(plan.transport, "readFile").mockRejectedValueOnce(new Error("too large"));
    expect((await plan.provider.run(request("plan"), () => {})).text).toBe('{"summary":"Fake plan","actions":[]}');
    expect(plan.calls("agent", "prompt")[1][3]).toContain("not valid JSON: the file can't be read (too large). Write it again.");
  });

  it("stops the wait and closes the tab on abort", async () => {
    const { transport, provider, robotTab } = await setup({ replyDelayMs: 60_000 });
    const controller = new AbortController();
    const running = provider.run(request("text", controller.signal), () => {});
    await vi.waitFor(async () => {
      const pane = (await snapshotOf(transport)).panes.find((p) => p.label?.startsWith("toko-"));
      expect(pane?.status).toBe("working");
    });
    controller.abort();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
    expect(await robotTab()).toBeUndefined();
  });

  it("M1: a workspace of the snapshot that closed since then gives a new workspace", async () => {
    const { transport, real, make, calls } = await setup();
    await real(target, ["workspace", "create", "--label", "Toko robots", "--no-focus"]);
    const provider = await make();
    const old = (await snapshotOf(transport)).workspaces.find((w) => w.label === "Toko robots");
    await real(target, ["workspace", "close", old?.id ?? ""]);
    await provider.run(request(), () => {});
    expect(calls("tab", "create")).toHaveLength(1);
    expect(calls("workspace", "create")).toHaveLength(1);
  });

  it("m1: two runs from the same snapshot make one workspace Toko robots", async () => {
    const { transport, make, calls } = await setup({ replyDelayMs: 50 });
    const [a, b] = [await make({ robotName: "A" }), await make({ robotName: "B" })];
    let most = 0;
    const watch = setInterval(() => {
      void snapshotOf(transport).then((s) => (most = Math.max(most, s.workspaces.filter((w) => w.label === "Toko robots").length)));
    }, 5);
    await Promise.all([a.run(request(), () => {}), b.run(request(), () => {})]);
    clearInterval(watch);
    expect(calls("workspace", "create")).toHaveLength(1);
    expect(calls("tab", "create")).toHaveLength(1);
    expect(most).toBe(1);
  });

  it("m2: a robot name that starts with '- ' gives a valid tab label", async () => {
    const { calls, make } = await setup();
    await (await make({ robotName: "- - x" })).run(request(), () => {});
    expect(calls("tab", "rename")[0].at(-1)).toBe("x");
  });

  it("m3: a failed rename of the new workspace tab closes the workspace", async () => {
    const { transport, exec, real, runError } = await setup();
    exec.mockImplementation(async (t, args, o) => (args[0] === "tab" && args[1] === "rename" ? failed("tab_not_found") : real(t, args, o)));
    const error = await runError();
    expect(error.message).toBe("tab_not_found");
    expect((await snapshotOf(transport)).workspaces.some((w) => w.label === "Toko robots")).toBe(false);
  });

  it("M4: gemini and qwen get --include-directories with the run folder; claude does not", async () => {
    for (const kind of ["gemini", "qwen"] as const) {
      const { transport, calls, provider } = await setup({ kind, args: ["--yolo"], folder: "/home/me/dev" });
      await provider.run(request(), () => {});
      const dir = transport.control.writtenFiles().find((f) => f.path.endsWith("/task.md"))?.path.replace("/task.md", "");
      expect(calls("agent", "start")[0].slice(-4)).toEqual(["--", "--yolo", "--include-directories", dir]);
    }
    const { calls, provider } = await setup({ folder: "/home/me/dev" });
    await provider.run(request(), () => {});
    expect(calls("agent", "start")[0]).not.toContain("--include-directories");
  });

  it("reuses the workspace Toko robots of the snapshot", async () => {
    const transport = createFakeHerdrTransport({ replyDelayMs: 0 });
    await transport.exec(target, ["workspace", "create", "--label", "Toko robots", "--no-focus"]);
    const snapshot = await snapshotOf(transport);
    const workspace = snapshot.workspaces.find((w) => w.label === "Toko robots");
    expect(workspace).toBeDefined();
    const exec = vi.spyOn(transport, "exec");
    const provider = createHerdrProvider({ transport, target, snapshot, kind: "pi", args: [], folder: "/home/me/dev", robotName: "Other" });
    await provider.run(request(), () => {});
    const calls = exec.mock.calls.map((call) => call[1]);
    expect(calls.filter((a) => a[0] === "workspace" && a[1] === "create")).toHaveLength(0);
    const tab = calls.find((a) => a[0] === "tab" && a[1] === "create");
    expect(tab).toEqual(expect.arrayContaining(["--workspace", workspace?.id, "--cwd", "/home/me/dev", "--label", "Other"]));
    expect(calls.find((a) => a[0] === "agent" && a[1] === "start")).not.toContain("--");
  });
});
