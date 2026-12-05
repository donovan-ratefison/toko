// @vitest-environment jsdom
// Storage: a localStorage that throws never breaks the page.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MobileCard } from "@/domain/mobile";
import {
  clearToken,
  loadAgents,
  loadBoardCards,
  loadBoards,
  loadCards,
  loadDevice,
  loadToken,
  saveBoardCards,
  saveBoards,
  saveCards,
  saveDevice,
  saveToken,
} from "./storage";
import type { LocalCard } from "./outbox";

const mobileCard = (id: string): MobileCard => ({
  id,
  title: id,
  excerpt: "",
  status: "draft",
  origin: "user",
  tags: [],
  boardIds: [],
  updatedAt: "2026-10-27T08:00:00.000Z",
});

const card = (id: string, state: LocalCard["state"]): LocalCard => ({ id, body: id, createdAt: "2026-10-27T08:00:00.000Z", state });

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("storage", () => {
  it("keeps the token, the device and the cards", () => {
    saveToken("t1");
    saveDevice({ id: "d1", name: "Pixel" });
    saveCards([card("a", "local")]);
    expect(loadToken()).toBe("t1");
    expect(loadDevice()).toEqual({ id: "d1", name: "Pixel" });
    expect(loadCards().map((item) => item.id)).toEqual(["a"]);
    clearToken();
    expect(loadToken()).toBeNull();
  });

  it("keeps the last 500 cards and every local card", () => {
    const cards = Array.from({ length: 600 }, (_, index) => card(`c${index}`, index === 550 ? "local" : "sent"));
    const kept = saveCards(cards);
    expect(kept).toHaveLength(501);
    expect(kept.at(-1)?.id).toBe("c550");
    expect(loadCards()).toHaveLength(501);
  });

  it("bad JSON or a bad board cache gives the default value", () => {
    window.localStorage.setItem("toko-mobile-cards", "{not json");
    window.localStorage.setItem("toko-mobile-agents", '{"a":1}');
    expect(loadCards()).toEqual([]);
    expect(loadAgents()).toEqual([]);
    window.localStorage.setItem("toko-mobile-board-cards", '[null, {"boardId":"b1","cards":"x"}]');
    expect(loadBoardCards("b1")).toBeNull();
  });

  it("does not throw when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(() => saveToken("t1")).not.toThrow();
    expect(() => clearToken()).not.toThrow();
    expect(loadToken()).toBeNull();
    expect(loadDevice()).toBeNull();
    expect(loadCards()).toEqual([]);
    expect(saveCards([card("a", "local")]).map((item) => item.id)).toEqual(["a"]);
    expect(() => saveBoards([{ id: "b1", name: "Work", isInbox: false, cardCount: 1 }])).not.toThrow();
    expect(() => saveBoardCards("b1", [mobileCard("c1")])).not.toThrow();
    expect(loadBoards()).toEqual([]);
    expect(loadBoardCards("b1")).toBeNull();
  });

  it("keeps the board list and the cards of the last 10 boards", () => {
    saveBoards([{ id: "b1", name: "Work", isInbox: false, cardCount: 1 }]);
    expect(loadBoards().map((board) => board.id)).toEqual(["b1"]);
    for (let index = 0; index < 12; index += 1) saveBoardCards(`b${index}`, [mobileCard(`c${index}`)]);
    saveBoardCards("b5", [mobileCard("new")]);
    expect(loadBoardCards("b5")?.map((item) => item.id)).toEqual(["new"]);
    expect(loadBoardCards("b11")?.map((item) => item.id)).toEqual(["c11"]);
    expect(loadBoardCards("b1")).toBeNull();
    expect(loadBoardCards("unknown")).toBeNull();
  });
});
