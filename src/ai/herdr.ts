// Herdr provider (change herdr-robots, H40, H41, design 3): a robot run on a new Herdr agent. The agent reads the
// task in a file and writes its answer to a file.
import type { AIProvider } from "@/ai/types";
import {
  cacheFileName,
  HerdrCommandError,
  type HerdrAgentKind,
  type HerdrSnapshot,
  type HerdrTarget,
  type HerdrTransport,
} from "@/domain/herdr";
import { newId } from "@/domain/ids";
import {
  cleanSendText,
  closeHerdrItem,
  createTab,
  createWorkspace,
  fetchHostState,
  promptAgent,
  readPane,
  renameHerdrItem,
  startAgent,
  waitForAgent,
} from "@/herdr/client";
import { extractReply } from "@/herdr/reply";
import { toBase64 } from "@/herdr/reply-file";
import { findPane, slugName } from "@/herdr/view";

export interface HerdrProviderOptions {
  transport: HerdrTransport;
  target: HerdrTarget;
  /** A snapshot of the host (to find the workspace "Toko robots"). It can be some seconds old. */
  snapshot: HerdrSnapshot;
  kind: HerdrAgentKind;
  /** Agent arguments, one argv item each. */
  args: string[];
  /** Working folder of the agent. Null: ~/.cache/toko/herdr/robots, the same folder for all the runs. */
  folder: string | null;
  /** Name of the robot: the tab label and the agent name come from it. */
  robotName: string;
}

/** provider.id is "herdr". run() rejects with an Error whose message is readable; a failure leaves the agent tab open
 * and the error has `closeAgent()` to close it (see design 3, step 9). */
export interface HerdrRunError extends Error {
  closeAgent?: () => Promise<void>;
}

const ROBOT_WORKSPACE = "Toko robots";
const MAX_RESULT_BYTES = 1024 * 1024;
const START_BLOCKED =
  "The agent asks a question at start (for example: trust this folder). Answer it in Herdr, then run the robot again.";
/** These agents read and write files only in their folder and in the folders of --include-directories. */
const INCLUDE_DIRECTORIES: readonly HerdrAgentKind[] = ["gemini", "qwen"];

type RobotTab = { workspaceId: string; tabId: string; paneId: string };

/** The workspace "Toko robots" that a run created, by transport and host. A run that starts during the creation (its
 * snapshot does not have the workspace yet) uses the same workspace. */
const createdWorkspaces = new WeakMap<HerdrTransport, Map<string | null, Promise<RobotTab>>>();

/** Why this result.json is not a plan answer, or null when it is one JSON object. */
function jsonProblem(text: string): string | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? null : "it is not one JSON object";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function abortError(): DOMException {
  return new DOMException("This operation was aborted", "AbortError");
}

export function createHerdrProvider(options: HerdrProviderOptions): AIProvider {
  const { transport, target, snapshot, kind, folder, robotName } = options;

  /** A new tab for the run in the workspace "Toko robots". A new workspace gives its first tab to the run: no idle
   * shell stays, and the workspace closes with its last tab. */
  async function robotTab(cwd: string, label: string): Promise<RobotTab> {
    let hosts = createdWorkspaces.get(transport);
    if (hosts === undefined) createdWorkspaces.set(transport, (hosts = new Map()));
    const pending = hosts.get(target.sshTarget);
    const known = snapshot.workspaces.find((w) => w.label === ROBOT_WORKSPACE)?.id;
    // No await between the get and the set below when nothing is known: two runs can't both create.
    const workspaceId = known ?? (pending === undefined ? undefined : (await pending.catch(() => null))?.workspaceId);
    if (workspaceId !== undefined) {
      try {
        return { workspaceId, ...(await createTab(transport, target, workspaceId, cwd, label)) };
      } catch (error) {
        // The workspace closed after the snapshot (its last run ended): make a new one.
        if (!(error instanceof HerdrCommandError && error.code === "workspace_not_found")) throw error;
      }
    }
    // ponytail: two runs that both get workspace_not_found at the same time make two workspaces.
    const created = createWorkspace(transport, target, ROBOT_WORKSPACE, cwd).then(async (tab) => {
      try {
        await renameHerdrItem(transport, target, "tab", tab.tabId, label);
        return tab;
      } catch (error) {
        await closeHerdrItem(transport, target, "workspace", tab.workspaceId).catch(() => {});
        throw error;
      }
    });
    hosts.set(target.sshTarget, created);
    created.catch(() => {
      if (hosts.get(target.sshTarget) === created) hosts.delete(target.sshTarget);
    });
    return created;
  }

  return {
    id: "herdr",
    run: async (request, onChunk) => {
      const plan = request.output === "plan";
      const file = plan ? "result.json" : "result.md";
      const id = newId();
      onChunk(`Running on ${kind} in Herdr...`);

      const taskPath = await transport.writeFile(target, cacheFileName(id, "task.md"), toBase64(`${request.system}\n\n---\n\n${request.user}\n`));
      const dir = taskPath.slice(0, taskPath.lastIndexOf("/"));
      // One folder for all the isolated runs: the agent asks to trust it one time only. The file makes the folder
      // again after a cache cleaning.
      const cwd =
        folder ??
        (await transport.writeFile(target, cacheFileName("robots", "README.md"), toBase64("Toko starts its robot agents in this folder.\n"))).replace(
          /\/README\.md$/,
          "",
        );
      const args = INCLUDE_DIRECTORIES.includes(kind) ? [...options.args, "--include-directories", dir] : options.args;
      // Herdr refuses a label that is empty, starts with "-" or is longer than 60 characters.
      const label = robotName.replace(/^[\s-]+/, "").slice(0, 60).trim() || "Robot";
      const tab = await robotTab(cwd, label);
      const closeAgent = () => closeHerdrItem(transport, target, "tab", tab.tabId);

      // Abort stops the herdr command that runs now (each wait has the job id `id`).
      const onAbort = () => void transport.cancel(id);
      request.signal.addEventListener("abort", onAbort);
      const alive = () => {
        if (request.signal.aborted) throw abortError();
      };
      const status = async () => findPane(await fetchHostState(transport, target, undefined), tab.paneId)?.status;
      /** Sends the text and waits until the agent is idle or done. A blocked agent waits for the user in Herdr. */
      const ask = async (text: string) => {
        alive();
        await promptAgent(transport, target, tab.paneId, text, { wait: true, jobId: id });
        for (;;) {
          alive();
          const now = await status();
          if (now !== "blocked" && now !== "working") return;
          alive();
          await waitForAgent(transport, target, tab.paneId, id);
        }
      };
      /** The result file text, else why there is no answer in it. */
      const read = async (): Promise<{ text: string | null; problem: string | null }> => {
        try {
          const text = await transport.readFile(target, cacheFileName(id, file), MAX_RESULT_BYTES);
          if (text === null) return { text, problem: "the file does not exist" };
          return { text, problem: plan ? jsonProblem(text) : null };
        } catch (error) {
          return { text: null, problem: `the file can't be read (${error instanceof Error ? error.message : String(error)})` };
        }
      };

      try {
        alive();
        // validAgentName: 40 characters at most.
        const name = `toko-${slugName(robotName).slice(0, 28).replace(/-+$/, "")}-${id.slice(-6)}`;
        try {
          await startAgent(transport, target, name, kind, tab.paneId, args, id);
        } catch (error) {
          if (error instanceof HerdrCommandError && error.code === "agent_not_ready") throw new Error(START_BLOCKED, { cause: error });
          throw error;
        }
        alive();
        if ((await status()) === "blocked") throw new Error(START_BLOCKED);
        const before = await readPane(transport, target, tab.paneId, 1000, "recent-unwrapped").catch(() => "");
        const prompt =
          `Read the task in ${dir}/task.md and do it. Write only your final answer to ${dir}/${file}. ` +
          "Do not change any other file. Do not ask questions: if something is not clear, make the best choice and say it in the answer." +
          (plan ? " The file must contain one JSON object, the shape is in the task." : "");
        await ask(prompt);
        let result = await read();
        if (plan && result.problem !== null) {
          await ask(`${dir}/result.json is missing or not valid JSON: ${result.problem}. Write it again.`);
          result = await read();
        }
        let text = result.problem === null ? result.text : null;
        if (!plan && !text?.trim()) {
          // No result.md: the reply on the screen, as a send reads it.
          alive();
          const after = await readPane(transport, target, tab.paneId, 1000, "recent-unwrapped");
          text = extractReply(before, after, cleanSendText(prompt)) || null;
        }
        alive();
        if (text === null) throw new Error(`The agent wrote no answer to ${file}.`);
        // The answer is safe: a tab that does not close is not a failure of the run.
        await closeAgent().catch(() => {});
        return { text, usage: { inputTokens: 0, outputTokens: 0, costUsd: null } };
      } catch (error) {
        if (request.signal.aborted) {
          await closeAgent().catch(() => {});
          throw abortError();
        }
        const failure: HerdrRunError = error instanceof Error ? error : new Error(String(error));
        failure.closeAgent = closeAgent;
        throw failure;
      } finally {
        request.signal.removeEventListener("abort", onAbort);
      }
    },
  };
}
