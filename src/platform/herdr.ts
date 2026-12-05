// Herdr transport (change herdr-integration, design 1). Desktop: the Rust commands herdr_exec, herdr_cancel,
// herdr_locate, herdr_locate_hc, herdr_locate_direct, herdr_start_server, herdr_write_file, herdr_read_file,
// herdr_clean_cache, direct_open_terminal and agent_session_read. Browser: the fake Herdr.
import { Channel, invoke, isTauri, type InvokeArgs } from "@tauri-apps/api/core";
import {
  HerdrTransportError,
  type HerdrExecResult,
  type HerdrTransport,
  type HerdrTransportErrorKind,
  type SessionText,
} from "@/domain/herdr";
import { createFakeHerdrTransport } from "@/herdr/fake-transport";

const ERROR_KINDS: readonly string[] = [
  "program-not-found",
  "timeout",
  "cancelled",
  "invalid-target",
  "invalid-program",
  "unsupported",
  "spawn-failed",
  "write-failed",
  "too-large",
  "read-failed",
] satisfies HerdrTransportErrorKind[];

/** Calls a Rust command. Its error "<kind>: <message>" becomes a HerdrTransportError (unknown kind: spawn-failed). */
async function call<T>(command: string, args?: InvokeArgs): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (error) {
    const text = String(error);
    const match = /^([a-z-]+): ([\s\S]*)$/.exec(text);
    if (match && ERROR_KINDS.includes(match[1])) {
      throw new HerdrTransportError(match[1] as HerdrTransportErrorKind, match[2]);
    }
    throw new HerdrTransportError("spawn-failed", text);
  }
}

function lineChannel(onLine: (line: string) => void): Channel<string> {
  const channel = new Channel<string>();
  channel.onmessage = onLine;
  return channel;
}

function createTauriHerdrTransport(): HerdrTransport {
  return {
    exec: (target, args, options = {}) =>
      call<HerdrExecResult>("herdr_exec", {
        target,
        args,
        timeoutMs: options.timeoutMs ?? 15000,
        jobId: options.jobId ?? null,
        input: options.input ?? null,
        cwd: options.cwd ?? null,
        onLine: options.onLine ? lineChannel(options.onLine) : null,
      }),
    cancel: (jobId) => call("herdr_cancel", { jobId }),
    locate: () => call("herdr_locate"),
    locateHc: () => call("herdr_locate_hc"),
    locateDirect: () => call("herdr_locate_direct"),
    installHc: () => call<HerdrExecResult>("herdr_install_hc"),
    startServer: (program) => call("herdr_start_server", { program }),
    writeFile: (target, name, data) => call<string>("herdr_write_file", { target, name, data }),
    readFile: (target, name, maxBytes) => call<string | null>("herdr_read_file", { target, name, maxBytes }),
    cleanCache: (target, days) => call<void>("herdr_clean_cache", { target, days }),
    openTerminal: (program, args, cwd, terminal) => call<void>("direct_open_terminal", { program, args, cwd, terminal }),
    readSession: (query) => call<SessionText | null>("agent_session_read", { ...query }),
  };
}

export const herdrTransport: HerdrTransport = isTauri()
  ? createTauriHerdrTransport()
  : createFakeHerdrTransport({ exposeOnWindow: true });
