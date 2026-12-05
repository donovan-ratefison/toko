// Tests of the slash commands of each agent kind (change herdr-agent-actions, D1, D5).
import { describe, expect, it } from "vitest";
import { agentCommands, withRecentModel } from "./agent-commands";

describe("agentCommands", () => {
  it("gives /clear to claude, /new to pi and codex, and a Model entry to claude and pi only", () => {
    expect(agentCommands("claude")).toEqual({ clear: "/clear", compact: "/compact", model: true });
    expect(agentCommands("pi")).toEqual({ clear: "/new", compact: "/compact", model: true });
    expect(agentCommands("codex")).toEqual({ clear: "/new", compact: "/compact", model: false });
  });

  it("gives null for a plain terminal and another kind", () => {
    expect(agentCommands(null)).toBeNull();
    expect(agentCommands("opencode")).toBeNull();
    expect(agentCommands("toString")).toBeNull();
  });
});

describe("withRecentModel", () => {
  it("puts the model first, without a double, at most 5", () => {
    expect(withRecentModel(undefined, "opus")).toEqual(["opus"]);
    expect(withRecentModel(["sonnet", "opus", "haiku"], "opus")).toEqual(["opus", "sonnet", "haiku"]);
    expect(withRecentModel(["a", "b", "c", "d", "e"], "f")).toEqual(["f", "a", "b", "c", "d"]);
  });
});
