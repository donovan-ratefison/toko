// @vitest-environment jsdom
// Start guide (change start-guide): a new install opens the guide after init. Step 1 with claude found, Create agent,
// Next, Next, Create my first card, Send: the store has the direct agent, the board Start here, the card and its send.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { DIRECT_HOST_ID } from "@/domain/herdr";
import { START_BOARD, START_CARD, StartGuide } from "./StartGuide";

vi.mock("sonner", () => ({ toast: vi.fn() }));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

const byTestId = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

/** Lets the promises and the timers of the store run until the check is true. */
async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !check(); i++) await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  expect(check()).toBe(true);
}

async function click(testId: string): Promise<void> {
  await until(() => byTestId(testId) !== null);
  await act(async () => byTestId(testId)?.click());
}

it("a new install: the guide adds a claude agent, makes the first card on Start here and sends it", async () => {
  localStorage.clear();
  const fake = window.__tokoHerdrFake;
  if (fake === undefined) throw new Error("The browser build has no fake Herdr");
  fake.direct.setPrograms({ claude: "/usr/local/bin/claude", pi: null });
  fake.setReplyDelay(0);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<StartGuide />));
  await act(() => useAppStore.getState().init());
  expect(useAppStore.getState().startGuideOpen).toBe(true);
  expect(byTestId("start-guide-step")?.textContent).toBe("Step 1 of 3");

  await until(() => byTestId("start-guide-folder") !== null);
  const input = byTestId("start-guide-folder") as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "~/dev/toko");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("start-guide-create-agent");
  await until(() => byTestId("start-guide-agent-ready") !== null);
  await click("start-guide-next");
  await until(() => byTestId("start-guide-step")?.textContent === "Step 2 of 3");
  await click("start-guide-next");
  await until(() => byTestId("start-guide-step")?.textContent === "Step 3 of 3");
  await click("start-guide-create-card");
  await click("start-guide-send");
  await until(() => !useAppStore.getState().startGuideOpen);

  const state = useAppStore.getState();
  const [agent] = state.settings.herdr.direct.agents;
  expect(state.settings.herdr.direct.agents).toEqual([expect.objectContaining({ name: "claude", kind: "claude", cwd: "~/dev/toko" })]);
  expect(state.board?.name).toBe(START_BOARD);
  const cardId = state.inspectorCardId as string;
  expect(state.cards[cardId]?.bodyMd).toBe(START_CARD);
  expect(state.placements.some((placement) => placement.cardId === cardId)).toBe(true);
  await until(() => useAppStore.getState().cardSends[cardId] !== undefined);
  expect(useAppStore.getState().cardSends[cardId]).toMatchObject({ hostId: DIRECT_HOST_ID, paneId: agent?.id });
  expect(state.settings.startGuide).toBe("done");
});
