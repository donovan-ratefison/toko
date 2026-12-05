// The stream of a run of a direct agent (change toko-el-parity-lot5, lot H): the live text of the answer, the tool
// lines and the statistics of the run, from the JSON lines of claude (`--output-format stream-json`) and pi
// (`--mode json`). Pure functions, as toko-agent.el of toko.el.
import type { DirectAgentKind, DirectStats } from "@/domain/herdr";

export type Json = Record<string, unknown>;

export function asObject(value: unknown): Json | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : undefined;
}

/** The JSON objects of the lines of the output. A line that is not JSON is skipped. */
export function jsonLines(stdout: string): Json[] {
  return stdout.split("\n").flatMap((line) => {
    if (!line.trim().startsWith("{")) return [];
    try {
      const json = asObject(JSON.parse(line));
      return json === undefined ? [] : [json];
    } catch {
      return [];
    }
  });
}

/** The tool lines: tool name in lower case (claude or pi) -> the verb and the keys of the input, the first string
 * value is the argument. Read, Edited and Wrote show a file name without its folder. */
const TOOLS: Record<string, [verb: string, ...keys: string[]]> = {
  read: ["Read", "file_path", "path"],
  edit: ["Edited", "file_path", "path"],
  multiedit: ["Edited", "file_path"],
  write: ["Wrote", "file_path", "path"],
  notebookedit: ["Edited", "notebook_path"],
  bash: ["Ran", "command"],
  grep: ["Searched", "pattern"],
  glob: ["Listed", "pattern"],
  find: ["Listed", "pattern"],
  ls: ["Listed", "path"],
  webfetch: ["Fetched", "url"],
  websearch: ["Searched the web for", "query"],
  task: ["Started an agent:", "description"],
  agent: ["Started an agent:", "description"],
  todowrite: ["Updated the plan"],
};

const ARG_MAX = 60;

/** The live line of a use of the tool name with its input, for example "› Read reply.ts". A tool that is not in the
 * table shows its name only. The argument is the first line of the value, cut at 60 characters with "...". */
export function toolLine(name: string, input: unknown): string {
  const [verb, ...keys] = TOOLS[name.toLowerCase()] ?? [name];
  const values = asObject(input) ?? {};
  let arg = keys.map((key) => values[key]).find((value): value is string => typeof value === "string" && value.trim() !== "");
  if (arg === undefined) return `› ${verb}`;
  if (["Read", "Edited", "Wrote"].includes(verb)) arg = arg.split("/").at(-1) ?? arg;
  const line = arg.trim().split("\n")[0] ?? "";
  return `› ${verb} ${line.length > ARG_MAX ? `${line.slice(0, ARG_MAX - 3)}...` : line}`;
}

/** A new text block: a blank line after the text before. */
const newBlock = (text: string): string => (text === "" || text.endsWith("\n") ? text : `${text}\n\n`);

/** A tool line starts on a new line and ends with a line break. */
function addTool(text: string, name: unknown, input: unknown): string {
  if (typeof name !== "string") return text;
  return `${text === "" || text.endsWith("\n") ? text : `${text}\n`}${toolLine(name, input)}\n`;
}

/** The answer so far after the events of a run, from text (the answer before them). Only the text and the tool uses
 * show. claude: a `stream_event` content_block_start of type text starts a block, a content_block_delta text_delta
 * adds its text, an `assistant` event gives one tool line per tool_use part. pi: `message_update` text_start starts a
 * block, text_delta adds its delta, `tool_execution_start` gives a tool line. */
export function liveText(kind: DirectAgentKind, events: Json[], text = ""): string {
  for (const event of events) {
    if (kind === "claude") {
      const inner = asObject(event.event);
      if (event.type === "stream_event" && inner?.type === "content_block_start") {
        if (asObject(inner.content_block)?.type === "text") text = newBlock(text);
      } else if (event.type === "stream_event" && inner?.type === "content_block_delta") {
        const delta = asObject(inner.delta);
        if (delta?.type === "text_delta" && typeof delta.text === "string") text += delta.text;
      } else if (event.type === "assistant") {
        const content = asObject(event.message)?.content;
        for (const part of Array.isArray(content) ? content.map(asObject) : []) {
          if (part?.type === "tool_use") text = addTool(text, part.name, part.input);
        }
      }
    } else if (event.type === "message_update") {
      const inner = asObject(event.assistantMessageEvent);
      if (inner?.type === "text_start") text = newBlock(text);
      else if (inner?.type === "text_delta" && typeof inner.delta === "string") text += inner.delta;
    } else if (event.type === "tool_execution_start") {
      text = addTool(text, event.toolName, event.args);
    }
  }
  return text;
}

/** The sum of the numbers, or null when there is no number. */
function sum(...values: unknown[]): number | null {
  const numbers = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  return numbers.length === 0 ? null : numbers.reduce((a, b) => a + b, 0);
}

const stringOf = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

/** The statistics of a run from its standard output. claude: the last `result` (duration_ms, usage, total_cost_usd)
 * and the model of the `system` event. pi: the sums of the usage of the `message_end` events of the assistant, and
 * the model of the last one. No duration from the agent: elapsedMs, the time of the run. */
export function directStats(kind: DirectAgentKind, stdout: string, elapsedMs: number): DirectStats {
  const lines = jsonLines(stdout);
  let stats: DirectStats;
  if (kind === "claude") {
    const result = lines.filter((line) => line.type === "result").at(-1) ?? {};
    const usage = asObject(result.usage) ?? {};
    stats = {
      model: stringOf(lines.find((line) => line.type === "system")?.model),
      durationMs: sum(result.duration_ms),
      inputTokens: sum(usage.input_tokens),
      outputTokens: sum(usage.output_tokens),
      cacheTokens: sum(usage.cache_creation_input_tokens, usage.cache_read_input_tokens),
      costUsd: sum(result.total_cost_usd),
    };
  } else {
    const messages = lines.flatMap((line) => {
      const message = line.type === "message_end" ? asObject(line.message) : undefined;
      return message?.role === "assistant" ? [message] : [];
    });
    const usages = messages.map((message) => asObject(message.usage) ?? {});
    stats = {
      model: stringOf(messages.at(-1)?.model),
      durationMs: null,
      inputTokens: sum(...usages.map((usage) => usage.input)),
      outputTokens: sum(...usages.map((usage) => usage.output)),
      cacheTokens: sum(...usages.map((usage) => sum(usage.cacheRead, usage.cacheWrite))),
      costUsd: sum(...usages.map((usage) => asObject(usage.cost)?.total)),
    };
  }
  return { ...stats, durationMs: stats.durationMs ?? Math.round(elapsedMs) };
}

/** A token count as a short text: "850", "1.2k" or "12k". */
function count(tokens: number): string {
  if (tokens < 1000) return String(tokens);
  if (tokens < 9950) return `${(tokens / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(tokens / 1000)}k`;
}

/** The short text of the statistics, for example "opus · 38 s · 12k tokens · $0.04". The tokens are the input and
 * the output tokens. A part without a value is left out. No statistics: "". */
export function statsLabel(stats: DirectStats | null): string {
  if (stats === null) return "";
  const parts: string[] = [];
  if (stats.model !== null) parts.push(stats.model);
  if (stats.durationMs !== null) {
    const seconds = Math.round(stats.durationMs / 1000);
    parts.push(seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`);
  }
  const tokens = sum(stats.inputTokens, stats.outputTokens);
  if (tokens !== null) parts.push(`${count(tokens)} tokens`);
  const cost = stats.costUsd;
  if (cost !== null) parts.push(cost === 0 ? "$0.00" : cost < 0.01 ? "<$0.01" : `$${cost.toFixed(2)}`);
  return parts.join(" · ");
}
