import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { flush, lastToastMessage, makeApp, seedCard, type TestApp } from "./test-support";
import type { TerminalPreview } from "@/domain/herdr";

vi.mock("sonner", () => ({ toast: vi.fn() }));

function preview(id: string): TerminalPreview {
  return { id, hostId: "local", paneId: `w1:${id}`, sourceCardId: null, replySendId: null, tab: "output" };
}

// Click on the empty board background: the floating editors and the terminal previews close.
describe("closeAroundBoard", () => {
  let app: TestApp;

  beforeEach(async () => {
    vi.mocked(toast).mockClear();
    app = await makeApp();
  });

  async function openTwoEditorsAndOnePreview(): Promise<string[]> {
    const first = await seedCard(app.repos, "First");
    const second = await seedCard(app.repos, "Second");
    app.store.getState().openFloating(first.id);
    app.store.getState().openFloating(second.id);
    app.store.setState({ terminalPreviews: [preview("p1")], inspectorCardId: first.id, mergeCardIds: [first.id, second.id] });
    return [first.id, second.id];
  }

  it("closes the floating editors and the terminal previews, and keeps the inspector and the dialogs", async () => {
    const [first] = await openTwoEditorsAndOnePreview();
    vi.mocked(toast).mockClear();
    app.store.getState().closeAroundBoard();
    const state = app.store.getState();
    expect(state.floatingCardIds).toEqual([]);
    expect(state.terminalPreviews).toEqual([]);
    expect(state.inspectorCardId).toBe(first);
    expect(state.mergeCardIds).not.toBeNull();
    expect(lastToastMessage()).toBe("Closed 3 windows");
  });

  it("says Closed 1 window for one window", async () => {
    app.store.setState({ terminalPreviews: [preview("p1")] });
    app.store.getState().closeAroundBoard();
    expect(lastToastMessage()).toBe("Closed 1 window");
  });

  it("shows no toast when no window is open", () => {
    app.store.getState().closeAroundBoard();
    expect(toast).not.toHaveBeenCalled();
  });

  it("does nothing when the setting is off", async () => {
    await openTwoEditorsAndOnePreview();
    app.store.getState().setSettings({ boardClickClosesWindows: false });
    vi.mocked(toast).mockClear();
    app.store.getState().closeAroundBoard();
    expect(app.store.getState().floatingCardIds).toHaveLength(2);
    expect(app.store.getState().terminalPreviews).toHaveLength(1);
    expect(toast).not.toHaveBeenCalled();
  });

  it("deletes an empty quick note, as closeFloating does", async () => {
    await app.store.getState().quickNote();
    const id = app.store.getState().floatingCardIds.at(-1) as string;
    app.store.getState().closeAroundBoard();
    // The delete check waits CLOSE_WAIT_MS (50 ms) for the last write of the editor.
    await new Promise((resolve) => setTimeout(resolve, 80));
    await flush();
    expect(await app.repos.cards.get(id)).toBeNull();
  });
});
