import { describe, expect, it } from "vitest";
import { version } from "../../package.json";
import { agentProject } from "./mobile";
import {
  bundleManifest,
  gainsRisk,
  isModId,
  mergeOffers,
  modEntryUrl,
  modEventAllowed,
  modReadyData,
  modRequestError,
  newerVersion,
  parseCatalog,
  parseModLink,
  parseModMessage,
  type CatalogMod,
  type ModInfo,
} from "./mods";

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

// Two entries of the catalog.json that scripts/pack-mods.mjs writes for mods/examples.
const CATALOG = {
  format: 1,
  mods: [
    {
      id: "aquarium",
      name: "Aquarium",
      version: "0.2.2",
      kind: "view",
      description: "A calm planted tank: each agent is a fish.",
      permissions: ["read", "write"],
      bundle: "aquarium.tokomod",
      sha256: "98cf84a6fa776d9e8d81d30e3a8dfc2fcf9fc175f75207a2e5a9d6a7b5a5a3d4",
      size: 736658,
      preview: "aquarium.png",
    },
    {
      id: "hello",
      name: "Hello",
      version: "0.2.0",
      kind: "view",
      description: "The boards with their card count, and a form that creates a card.",
      permissions: ["read", "write"],
      bundle: "hello.tokomod",
      sha256: "23380cc1772b45cb2057ae40ff11173e21d7f436eea822b4d2f75f8609e28296",
      size: 36799,
      preview: "hello.png",
    },
  ],
};

describe("mods: catalog", () => {
  it("parseCatalog reads the catalog of scripts/pack-mods.mjs", () => {
    const mods = parseCatalog(CATALOG);
    expect(mods.map((mod) => mod.id)).toEqual(["aquarium", "hello"]);
    expect(mods[1]).toMatchObject({ bundle: "hello.tokomod", size: 36799, preview: "hello.png" });
  });

  it("parseCatalog keeps only the valid entries", () => {
    const [good] = CATALOG.mods;
    const bad = [
      { ...good, id: "../x" },
      { ...good, name: 3 },
      { ...good, permissions: "read" },
      { ...good, permissions: [1] },
      { ...good, sha256: "abc" },
      { ...good, sha256: "z".repeat(64) },
      { ...good, size: "1" },
      { ...good, preview: 1 },
      null,
      "x",
    ];
    expect(parseCatalog({ format: 1, mods: [...bad, { ...good, preview: null }] })).toEqual([{ ...good, preview: null }]);
  });

  it("parseCatalog returns no entry for another format or shape", () => {
    expect(parseCatalog({ ...CATALOG, format: 2 })).toEqual([]);
    expect(parseCatalog({ format: 1, mods: {} })).toEqual([]);
    expect(parseCatalog(null)).toEqual([]);
    expect(parseCatalog([])).toEqual([]);
  });

  it("mergeOffers keeps the bundled example unless the catalog has a newer version", () => {
    const example = (id: string, name: string, version: string) => ({ id, name, version, kind: "view", description: "", permissions: [] }) as unknown as ModInfo;
    const entry = (id: string, name: string, version: string): CatalogMod => ({ ...CATALOG.mods[0], id, name, version });
    const offers = mergeOffers(
      [example("hello", "Hello", "0.2.0"), example("fire", "Fire", "1.0.0"), example("neon", "Neon", "1.0.0")],
      [entry("hello", "Hello", "0.2.0"), entry("fire", "Fire", "1.1.0"), entry("neon", "Neon", "0.9.0"), entry("zen", "Aa zen", "0.1.0")],
    );
    expect(offers.map((offer) => [offer.id, offer.source, offer.version])).toEqual([
      ["zen", "catalog", "0.1.0"],
      ["fire", "catalog", "1.1.0"],
      ["hello", "bundled", "0.2.0"],
      ["neon", "bundled", "1.0.0"],
    ]);
    expect(offers[1].entry?.id).toBe("fire");
    expect(offers[2].entry).toBeUndefined();
  });
});

describe("mods: bundle file", () => {
  const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  const bundle = (manifest: string, id: unknown = "clock", path = "mod.json") =>
    JSON.stringify({ id, files: [{ path: "index.html", data: base64("<p>Hi</p>") }, { path, data: base64(manifest) }] });

  it("reads the mod.json fields, with UTF-8 text", () => {
    const manifest = JSON.stringify({ name: "Horloge à l'heure", version: "1.2.0", kind: "view", description: "Shows the time.", permissions: ["read", "network"] });
    expect(bundleManifest(bundle(manifest))).toEqual({
      id: "clock",
      name: "Horloge à l'heure",
      version: "1.2.0",
      kind: "view",
      description: "Shows the time.",
      permissions: ["read", "network"],
    });
  });

  it("gives defaults for the fields that are not name or kind", () => {
    expect(bundleManifest(bundle(JSON.stringify({ name: "A", kind: "skin", permissions: "read" })))).toEqual({
      id: "clock",
      name: "A",
      version: "",
      kind: "skin",
      description: "",
      permissions: [],
    });
  });

  it("is null for a text that is not a mod bundle", () => {
    const good = JSON.stringify({ name: "A", kind: "view" });
    for (const text of [
      "",
      "not json",
      "null",
      "[]",
      JSON.stringify({ id: "clock" }),
      bundle(good, "../clock"),
      bundle(good, 3),
      bundle(good, "clock", "sub/mod.json"),
      bundle(JSON.stringify({ kind: "view" })),
      bundle(JSON.stringify({ name: "A" })),
      bundle("null"),
      bundle("{not json"),
      JSON.stringify({ id: "clock", files: [{ path: "mod.json", data: "%%" }] }),
      JSON.stringify({ id: "clock", files: [{ path: "mod.json", data: btoa(String.fromCharCode(0xff, 0xfe)) }] }),
      JSON.stringify({ id: "clock", files: [null] }),
    ]) {
      expect(bundleManifest(text), text).toBeNull();
    }
  });
});

describe("mods: website link", () => {
  it("gives the id of toko://mod/install?id=<id>", () => {
    expect(parseModLink("toko://mod/install?id=clock")).toBe("clock");
    expect(parseModLink("toko://mod/install?id=my-clock-2&from=site")).toBe("my-clock-2");
  });

  it("is null for an id that is not valid", () => {
    for (const id of ["Clock", "-clock", "a%2Fb", "..", "a".repeat(65), ""]) expect(parseModLink(`toko://mod/install?id=${id}`), id).toBeNull();
    expect(parseModLink("toko://mod/install?id=a&id=b")).toBeNull();
  });

  it("is null for another path, host or scheme", () => {
    for (const url of ["toko://mod/remove?id=clock", "toko://mod/install/x?id=clock", "toko://board/install?id=clock", "https://mod/install?id=clock", "tokomod://mod/install?id=clock"]) {
      expect(parseModLink(url), url).toBeNull();
    }
  });

  it("is null without an id and for an empty text", () => {
    expect(parseModLink("toko://mod/install")).toBeNull();
    expect(parseModLink("toko://mod/install?name=clock")).toBeNull();
    expect(parseModLink("")).toBeNull();
    expect(parseModLink("clock")).toBeNull();
  });
});
