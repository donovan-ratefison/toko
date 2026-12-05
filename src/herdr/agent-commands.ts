/** Agent actions (change herdr-agent-actions, H49 to H52): the slash commands of each agent kind. */

export interface AgentCommands {
  /** Clears the context: a new conversation. */
  clear: string;
  compact: string;
  /** The agent takes `/model <name>`. False: no Model entry (codex opens a picker only). */
  model: boolean;
}

const COMMANDS: Record<string, AgentCommands> = {
  claude: { clear: "/clear", compact: "/compact", model: true },
  pi: { clear: "/new", compact: "/compact", model: true },
  codex: { clear: "/new", compact: "/compact", model: false },
};

/** The commands of the agent kind. Null: a plain terminal or a kind without agent actions. */
export function agentCommands(kind: string | null): AgentCommands | null {
  return kind !== null && Object.hasOwn(COMMANDS, kind) ? COMMANDS[kind]! : null;
}

/** Model names offered by default in the Model menu, after the recent ones. */
export const DEFAULT_MODELS: Record<string, string[]> = {
  claude: ["opus", "sonnet", "haiku"],
};

/** The recent models of a kind with this model first, without a double, at most 5. */
export function withRecentModel(recent: string[] | undefined, model: string): string[] {
  return [model, ...(recent ?? []).filter((name) => name !== model)].slice(0, 5);
}

/** Herdr returns from `agent prompt` before the agent reads the Enter key: a prompt sent at once after a command
 * joins it ("/clearReply ..."). Checked on claude and pi: 1 s is enough, 0.3 s is not.
 * ponytail: fixed pause, raise it for a slow SSH host if a joined prompt shows again. */
export const COMMAND_SETTLE_MS = 1500;
