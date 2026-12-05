// Tests of the desktop Herdr transport: arguments of the Rust commands and mapping of their errors.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HerdrTransportError } from "@/domain/herdr";

const invoke = vi.fn();
// vi.mock runs first: the class must be hoisted too.
const { Channel } = vi.hoisted(() => ({
  Channel: class {
    onmessage: (line: string) => void = () => {};
  },
}));
vi.mock("@tauri-apps/api/core", () => ({ Channel, isTauri: () => true, invoke: (...args: unknown[]) => invoke(...args) }));

import { herdrTransport } from "./herdr";

const target = { sshTarget: null, program: "herdr" };

describe("desktop herdr transport", () => {
  beforeEach(() => {
    invoke.mockReset();
  });

  it("calls herdr_exec with the default timeout or the given one and the job id, and calls the other commands", async () => {
    invoke.mockResolvedValue({ code: 0, stdout: "{}", stderr: "" });
    await expect(herdrTransport.exec(target, ["api", "snapshot"])).resolves.toEqual({ code: 0, stdout: "{}", stderr: "" });
    expect(invoke).toHaveBeenCalledWith("herdr_exec", { target, args: ["api", "snapshot"], timeoutMs: 15000, jobId: null, input: null, cwd: null, onLine: null });
    invoke.mockResolvedValue(null);
    await herdrTransport.exec(target, [], { timeoutMs: 500, jobId: "j1" });
    expect(invoke).toHaveBeenLastCalledWith("herdr_exec", { target, args: [], timeoutMs: 500, jobId: "j1", input: null, cwd: null, onLine: null });
    // onLine: a Tauri Channel that calls it for each line.
    const onLine = vi.fn();
    await herdrTransport.exec(target, [], { onLine });
    const channel = (invoke.mock.lastCall?.[1] as { onLine: InstanceType<typeof Channel> }).onLine;
    expect(channel).toBeInstanceOf(Channel);
    channel.onmessage("a");
    expect(onLine).toHaveBeenCalledWith("a");
    await herdrTransport.cancel("j1");
    expect(invoke).toHaveBeenLastCalledWith("herdr_cancel", { jobId: "j1" });
    await expect(herdrTransport.locate()).resolves.toBeNull();
    expect(invoke).toHaveBeenLastCalledWith("herdr_locate", undefined);
    await herdrTransport.startServer("/usr/bin/herdr");
    expect(invoke).toHaveBeenLastCalledWith("herdr_start_server", { program: "/usr/bin/herdr" });
  });

  it("calls herdr_write_file and maps its write-failed error (R9)", async () => {
    invoke.mockResolvedValue("/home/me/.cache/toko/herdr/s1/image-1.png");
    const remote = { sshTarget: "atlas", program: "herdr" };
    await expect(herdrTransport.writeFile(remote, ".cache/toko/herdr/s1/image-1.png", "aGk=")).resolves.toBe(
      "/home/me/.cache/toko/herdr/s1/image-1.png",
    );
    expect(invoke).toHaveBeenLastCalledWith("herdr_write_file", { target: remote, name: ".cache/toko/herdr/s1/image-1.png", data: "aGk=" });
    invoke.mockRejectedValue("write-failed: ssh: connect to host atlas port 22: Connection refused");
    await expect(herdrTransport.writeFile(remote, ".cache/toko/herdr/s1/image-1.png", "aGk=")).rejects.toMatchObject({
      kind: "write-failed",
      message: "ssh: connect to host atlas port 22: Connection refused",
    });
  });

  it("calls herdr_read_file and herdr_clean_cache, and maps too-large and read-failed (H41, H43)", async () => {
    const name = ".cache/toko/herdr/r1/reply.md";
    invoke.mockResolvedValue("done");
    await expect(herdrTransport.readFile(target, name, 1000)).resolves.toBe("done");
    expect(invoke).toHaveBeenLastCalledWith("herdr_read_file", { target, name, maxBytes: 1000 });
    invoke.mockResolvedValue(null);
    await herdrTransport.cleanCache(target, 7);
    expect(invoke).toHaveBeenLastCalledWith("herdr_clean_cache", { target, days: 7 });
    invoke.mockRejectedValue(`too-large: ${name} is larger than 1000 bytes`);
    await expect(herdrTransport.readFile(target, name, 1000)).rejects.toMatchObject({ kind: "too-large" });
    invoke.mockRejectedValue("read-failed: ssh: connect to host atlas port 22: Connection refused");
    await expect(herdrTransport.readFile(target, name, 1000)).rejects.toMatchObject({
      kind: "read-failed",
      message: "ssh: connect to host atlas port 22: Connection refused",
    });
  });

  it("maps a known error kind, a refused program, and an unknown error to spawn-failed with the whole text", async () => {
    invoke.mockRejectedValue("timeout: herdr did not finish in 500 ms");
    const error = await herdrTransport.exec(target, []).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HerdrTransportError);
    expect(error).toMatchObject({ kind: "timeout", message: "herdr did not finish in 500 ms" });
    invoke.mockRejectedValue("invalid-program: /bin/sh is not the herdr program");
    await expect(herdrTransport.exec({ sshTarget: null, program: "/bin/sh" }, [])).rejects.toMatchObject({
      kind: "invalid-program",
      message: "/bin/sh is not the herdr program",
    });
    invoke.mockRejectedValue("Command herdr_exec not found");
    await expect(herdrTransport.exec(target, [])).rejects.toMatchObject({ kind: "spawn-failed", message: "Command herdr_exec not found" });
    invoke.mockRejectedValue("other: text");
    await expect(herdrTransport.locate()).rejects.toMatchObject({ kind: "spawn-failed", message: "other: text" });
  });
});
