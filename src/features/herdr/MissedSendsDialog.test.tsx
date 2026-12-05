// @vitest-environment jsdom
// Missed scheduled sends (change herdr-round-2, P10): one row per send, Send now and Cancel, Send all and Cancel all.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { CardSend } from "@/domain/herdr";
import type { Card } from "@/domain/types";
import { MissedSendsDialog } from "./MissedSendsDialog";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function missed(id: string, cardId: string, at: Date, partial: Partial<CardSend> = {}): CardSend {
  return {
    id, cardId, boardId: null, hostId: "local", hostLabel: "This computer", paneId: "p1", agent: "pi", paneLabel: "impl-invoice",
    placeLabel: "toko / agents", sentAt: at.toISOString(), status: "scheduled", createReplyCard: true, beforeText: "", replyText: null,
    replyCardId: null, repliedAt: null, error: null, scheduledAt: at.toISOString(), scheduleMode: "time", scheduledText: "Check the logs\nthen fix", queueOrder: null, forcedStart: false, launch: null, agentSession: null, templateNames: [], endedAt: null, replyFromFile: false, attachImages: true, sendContext: "none", templatesChosen: false, threadSendId: null, clearFirst: false, delivered: true, notifyNtfy: "inherit", plannedStart: null, plannedEnd: null, held: false, directArgs: [], stats: null,
    ...partial,
  };
}

const SENDS = [
  missed("m1", "c1", new Date(2026, 9, 19, 9, 0)),
  missed("m2", "c-missing", new Date(2026, 9, 18, 14, 30), { agent: "claude", paneLabel: "review" }),
];

let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 19, 16, 0));
  useAppStore.setState({
    cards: { c1: { id: "c1", title: "Invoice total" } as Card },
    herdrMissedSends: SENDS,
    sendMissedSends: vi.fn(),
    stopWaiting: vi.fn(async () => {}),
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<MissedSendsDialog />));
});

afterEach(() => {
  vi.useRealTimers();
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const findAll = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`)];

describe("MissedSendsDialog", () => {
  it("Send now and Cancel act on one send, Send all and Cancel all on all; Escape keeps the dialog", () => {
    const state = useAppStore.getState();
    act(() => findAll("herdr-missed-send")[1]?.click());
    expect(state.sendMissedSends).toHaveBeenCalledWith(["m2"]);
    act(() => findAll("herdr-missed-cancel")[0]?.click());
    expect(state.stopWaiting).toHaveBeenCalledWith("m1");
    act(() => find("herdr-missed-send-all")?.click());
    expect(state.sendMissedSends).toHaveBeenLastCalledWith(["m1", "m2"]);
    act(() => find("herdr-missed-cancel-all")?.click());
    expect(state.stopWaiting).toHaveBeenCalledTimes(3);
    act(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(find("herdr-missed-dialog")).not.toBeNull();
    act(() => useAppStore.setState({ herdrMissedSends: [] }));
    expect(find("herdr-missed-dialog")).toBeNull();
  });
});
