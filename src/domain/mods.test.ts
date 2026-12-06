import { describe, expect, it } from "vitest";
import { version } from "../../package.json";
import { agentProject } from "./mobile";
import { gainsRisk, isModId, modEntryUrl, modEventAllowed, modReadyData, modRequestError, newerVersion, parseModMessage } from "./mods";

describe("mods: id rule", () => {
  it("accepts lower case letters, digits and dashes, 1 to 64 characters, not a leading dash", () => {
    expect(isModId("hello")).toBe(true);
    expect(isModId("3d-board")).toBe(true);
    expect(isModId("a".repeat(64))).toBe(true);
    expect(isModId("a".repeat(65))).toBe(false);
    expect(isModId("-hello")).toBe(false);
    expect(isModId("Hello")).toBe(false);
    expect(isModId("../x")).toBe(false);
    expect(isModId("")).toBe(false);
    expect(isModId(null)).toBe(false);
  });
});

describe("mods: permissions", () => {
  it("read actions need read, write actions need write", () => {
    for (const action of ["agents", "threads", "thread", "boards", "cards", "card"]) {
      expect(modRequestError(action, ["read"])).toBeNull();
      expect(modRequestError(action, ["write", "network"])).toEqual({ status: 403, error: "This mod has no read permission." });
    }
    for (const action of ["capture", "send", "reply"]) {
      expect(modRequestError(action, ["write"])).toBeNull();
      expect(modRequestError(action, ["read"])).toEqual({ status: 403, error: "This mod has no write permission." });
    }
  });

  it("desktop actions: question needs read, answer needs write, data and data.save need none", () => {
    expect(modRequestError("question", ["read"])).toBeNull();
    expect(modRequestError("question", ["write"])).toEqual({ status: 403, error: "This mod has no read permission." });
    expect(modRequestError("answer", ["write"])).toBeNull();
    expect(modRequestError("answer", ["read"])).toEqual({ status: 403, error: "This mod has no write permission." });
    expect(modRequestError("data", [])).toBeNull();
    expect(modRequestError("data.save", [])).toBeNull();
  });

  it("pair and unknown actions are 404", () => {
    expect(modRequestError("pair", ["read", "write", "network"])).toEqual({ status: 404, error: "Unknown action." });
    expect(modRequestError("mods", ["read", "write", "network"])).toEqual({ status: 404, error: "Unknown action." });
    expect(modRequestError("delete", ["read", "write"])).toEqual({ status: 404, error: "Unknown action." });
    expect(modRequestError("toString", ["read", "write"])).toEqual({ status: 404, error: "Unknown action." });
  });
});

describe("mods: events", () => {
  it("ready, theme, command and visibility need no permission; the other events need read", () => {
    for (const name of ["ready", "theme", "command", "visibility"]) expect(modEventAllowed(name, [])).toBe(true);
    for (const name of ["agents", "agent.state", "agent.done", "card.created", "board.opened", "threads", "chat.opened", "chat.resized", "chat.closed", "chat.sent"]) {
      expect(modEventAllowed(name, ["write"])).toBe(false);
      expect(modEventAllowed(name, ["read"])).toBe(true);
    }
  });
});

describe("mods: bridge messages", () => {
  it("a request with or without a body", () => {
    expect(parseModMessage({ type: "toko:request", id: 1, action: "boards" })).toEqual({ ok: true, request: { type: "toko:request", id: 1, action: "boards" } });
    expect(parseModMessage({ type: "toko:request", id: 2, action: "cards", body: { text: "x" } })).toEqual({
      ok: true,
      request: { type: "toko:request", id: 2, action: "cards", body: { text: "x" } },
    });
  });

  it("a bad request with an id is a 400; without a number id it is ignored", () => {
    expect(parseModMessage({ type: "toko:request", id: 3 })).toEqual({ ok: false, id: 3, error: "The request has no action." });
    expect(parseModMessage({ type: "toko:request", id: 4, action: "cards", body: [1] })).toEqual({ ok: false, id: 4, error: "The request body is not an object." });
    expect(parseModMessage({ type: "toko:request", id: 5, action: "cards", body: null })).toEqual({ ok: false, id: 5, error: "The request body is not an object." });
    expect(parseModMessage({ type: "toko:request", id: "6", action: "boards" })).toBeNull();
    expect(parseModMessage({ type: "toko:request", id: Number.NaN, action: "boards" })).toBeNull();
    expect(parseModMessage({ type: "other", id: 7, action: "boards" })).toBeNull();
    expect(parseModMessage("toko:request")).toBeNull();
    expect(parseModMessage(null)).toBeNull();
  });
});

describe("mods: entry URL", () => {
  it("encodes each path segment, keeps the slashes", () => {
    expect(modEntryUrl("hello", "index.html", false)).toBe("toko-mod://localhost/hello/index.html");
    expect(modEntryUrl("hello", "dist/my page#1.html", false)).toBe("toko-mod://localhost/hello/dist/my%20page%231.html");
    expect(modEntryUrl("hello", "index.html", true)).toBe("http://toko-mod.localhost/hello/index.html");
  });
});

describe("mods: ready data", () => {
  const mod = (permissions: string[]) => ({ id: "aquarium", kind: "view", permissions });

  it("actions follow the permissions and the platform; pair and mods are never in it; version is the Toko version", () => {
    const desktop = modReadyData(mod(["read", "write"]), "desktop", null, { mode: "dark" });
    expect(desktop).toMatchObject({ modId: "aquarium", kind: "view", platform: "desktop", permissions: ["read", "write"], cardId: null, theme: { mode: "dark" }, version });
    expect(desktop.actions).toEqual(expect.arrayContaining(["agents", "threads", "message", "reply", "open", "chat.open", "chat.close", "answer", "data"]));
    expect(desktop.actions).not.toContain("pair");
    expect(desktop.actions).not.toContain("mods");

    const reader = modReadyData(mod(["read"]), "desktop", "card-1", null).actions;
    expect(reader).toContain("question");
    expect(reader).toContain("data");
    expect(reader).not.toContain("message");
    expect(reader).not.toContain("capture");
    expect(modReadyData(mod([]), "desktop", null, null).actions).toEqual(["data", "data.save"]);

    const phone = modReadyData(mod(["read", "write"]), "phone", null, null).actions;
    expect(phone).toEqual(expect.arrayContaining(["agents", "threads", "thread", "boards", "cards", "card", "capture", "send", "reply", "message"]));
    for (const action of ["open", "thread.read", "question", "data", "queue", "chat.open", "pair", "mods"]) expect(phone).not.toContain(action);
  });
});

describe("mods: agent color and project", () => {
  it("project: the last folder of cwd, else the workspace of place, else null", () => {
    expect(agentProject("/home/me/dev/prompt-forger", "toko / agents")).toBe("prompt-forger");
    expect(agentProject("/home/me/dev/toko/", "x / y")).toBe("toko");
    expect(agentProject("C:\\dev\\toko", "x / y")).toBe("toko");
    expect(agentProject(null, "toko / agents")).toBe("toko");
    expect(agentProject("/", "toko / agents")).toBe("toko");
    expect(agentProject(null, "")).toBeNull();
  });
});

describe("mods: example update", () => {
  it("newerVersion compares the dot parts as numbers", () => {
    expect(newerVersion("0.2.2", "0.1.0")).toBe(true);
    expect(newerVersion("0.10.0", "0.9.9")).toBe(true);
    expect(newerVersion("1.0", "1.0.0")).toBe(false);
    expect(newerVersion("1.0.0", "1.0.0")).toBe(false);
    expect(newerVersion("0.1.0", "0.2.0")).toBe(false);
    expect(newerVersion("", "0.1.0")).toBe(false);
    expect(newerVersion("0.1.0", "")).toBe(true);
    expect(newerVersion("1.x", "0.9")).toBe(true);
  });

  it("gainsRisk is true only for a new write or network permission", () => {
    expect(gainsRisk(["read"], ["read", "write"])).toBe(true);
    expect(gainsRisk(["write"], ["write", "network"])).toBe(true);
    expect(gainsRisk(["read", "write"], ["write"])).toBe(false);
    expect(gainsRisk([], ["read"])).toBe(false);
    expect(gainsRisk([], [])).toBe(false);
  });
});
