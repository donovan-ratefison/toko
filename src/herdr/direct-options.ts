// Change toko-el-parity lot I: the run options of a send to a direct agent (Model, presets, extra arguments), as
// toko-agent-flag-presets, toko-agent-join-extra and toko-agent-split-extra of toko.el.
import type { DirectAgentKind, DirectOptions } from "@/domain/herdr";

export interface DirectPreset {
  label: string;
  args: string[];
  detail: string;
  /** The agent can run any command without asking: a send with this preset asks first, each time. */
  danger?: boolean;
  /** The presets of one group exclude each other. The first preset of the group without args is the default.
   * A preset without group is a switch. */
  group?: string;
}

export const DIRECT_PRESETS: Record<DirectAgentKind, DirectPreset[]> = {
  claude: [
    { label: "Ask", args: [], detail: "The agent uses the permission settings of its folder.", group: "Permissions" },
    { label: "Plan", args: ["--permission-mode", "plan"], detail: "The agent makes a plan and does not change files.", group: "Permissions" },
    {
      label: "Accept edits",
      args: ["--permission-mode", "acceptEdits"],
      detail: "The agent changes files without asking. Other tools still need a permission.",
      group: "Permissions",
    },
    {
      label: "Skip all",
      args: ["--dangerously-skip-permissions"],
      detail: "The agent runs every tool without asking. Use it only in a folder you trust.",
      danger: true,
      group: "Permissions",
    },
    { label: "High effort", args: ["--effort", "high"], detail: "The model thinks more before it answers." },
  ],
  pi: [
    { label: "Read-only tools", args: ["--tools", "read,grep,find,ls"], detail: "The agent can read the files but cannot change them." },
    { label: "Trust project files", args: ["--approve"], detail: "pi trusts the project-local files for this run." },
    { label: "No context files", args: ["--no-context-files"], detail: "pi does not load AGENTS.md and CLAUDE.md." },
  ],
};

/** The default models of each kind. pi has none: the Model history of the settings gives them. */
export const DIRECT_MODELS: Record<DirectAgentKind, string[]> = { claude: ["opus", "sonnet", "haiku"], pi: [] };

export const NO_DIRECT_OPTIONS: DirectOptions = { model: null, presets: [], extra: [] };

const MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}$/;

/** A model name: never an option, no space. */
export const validModel = (name: string): boolean => MODEL.test(name);

/** The options that Toko sets itself on claude and pi. */
const OWN_FLAGS = ["-p", "--print", "--output-format", "--resume", "-r", "--session-id", "--mode", "--fork", "--fork-session", "--model"];

/** The error of the extra arguments, or null when they are good. An option of Toko (also as OPTION=VALUE) is refused. */
export function checkExtra(_kind: DirectAgentKind, extra: string[]): string | null {
  for (const arg of extra) {
    const flag = arg.split("=")[0] ?? "";
    if (arg === "") return "An extra argument is empty.";
    if (arg.includes("\n")) return "An extra argument contains a newline.";
    if (flag === "--model") return "Toko sets --model itself: use the Model choice.";
    if (OWN_FLAGS.includes(flag)) return `Toko sets ${flag} itself.`;
  }
  return null;
}

/** The arguments of the Extra arguments field: split on spaces, no quotes. */
export function parseExtra(text: string): string[] {
  return text.split(" ").filter((arg) => arg !== "");
}

/** `[--model M] <preset args in the order of DIRECT_PRESETS> <extra>`. A label that the kind does not have adds nothing. */
export function joinOptions(kind: DirectAgentKind, options: DirectOptions): string[] {
  const model = options.model === null ? [] : ["--model", options.model];
  const presets = DIRECT_PRESETS[kind].filter((preset) => options.presets.includes(preset.label)).flatMap((preset) => preset.args);
  return [...model, ...presets, ...options.extra];
}

/** The position of part in list, or -1. */
function findArgs(part: string[], list: string[]): number {
  for (let index = 0; index + part.length <= list.length; index++) {
    if (part.every((arg, offset) => list[index + offset] === arg)) return index;
  }
  return -1;
}

/** The reverse of joinOptions: the model, the labels of the presets whose args are in args, and the other args. */
export function splitOptions(kind: DirectAgentKind, args: string[]): DirectOptions {
  let rest = [...args];
  let model: string | null = null;
  const at = rest.indexOf("--model");
  if (at >= 0 && at + 1 < rest.length) {
    model = rest[at + 1] as string;
    rest.splice(at, 2);
  }
  const presets: string[] = [];
  for (const preset of DIRECT_PRESETS[kind]) {
    const index = preset.args.length === 0 ? -1 : findArgs(preset.args, rest);
    if (index < 0) continue;
    presets.push(preset.label);
    rest = [...rest.slice(0, index), ...rest.slice(index + preset.args.length)];
  }
  return { model, presets, extra: rest };
}

/** The first danger preset of the kind whose args are in args, or null. */
export function dangerOf(kind: DirectAgentKind, args: string[]): DirectPreset | null {
  return DIRECT_PRESETS[kind].find((preset) => preset.danger === true && preset.args.length > 0 && findArgs(preset.args, args) >= 0) ?? null;
}
