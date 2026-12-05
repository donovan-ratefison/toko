// Label actions (change board-labels): free text blocks on the canvas, never moved by tidy up.
import type { Command } from "@/app/commands";
import { guard, runCommand, undoAction, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { boundingBox, GAP, LABEL_DEFAULT_FONT_SIZE, LABEL_HEIGHT, LABEL_MAX_FONT_SIZE, LABEL_MIN_FONT_SIZE, LABEL_MIN_HEIGHT, LABEL_MIN_WIDTH, LABEL_WIDTH } from "@/domain/layout";
import type { Position } from "@/domain/layout";
import { cardRect, heightOf, selectedPlacements } from "@/app/selectors";
import type { Label, SurfaceColor } from "@/domain/types";

/** The store keeps labels of the current board only. */
function labelOf(state: AppState, labelId: string): Label | undefined {
  return state.labels.find((label) => label.id === labelId);
}

export function createLabelActions(ctx: StoreContext): Pick<
  AppState,
  "selectLabels" | "setEditingLabelId" | "createLabelAt" | "createLabelFromSelection" | "moveLabel" | "resizeLabel" | "rotateLabel" | "setLabelText" | "setLabelColor" | "setLabelTextColor" | "setLabelPinned" | "deleteLabels" | "openLabel"
> {
  function selectLabels(labelIds: string[]): void {
    const ids = labelIds.filter((id) => labelOf(ctx.get(), id) !== undefined);
    const current = ctx.get().selectedLabelIds;
    const same = ids.length === current.length && ids.every((id) => current.includes(id));
    if (!same) ctx.set({ selectedLabelIds: ids });
  }

  function setEditingLabelId(labelId: string | null): void {
    ctx.set({ editingLabelId: labelId });
  }

  /** One undoable create; redo restores the same label. Opens the text editor. */
  async function runCreateCommand(label: Omit<Label, "id" | "createdAt">): Promise<void> {
    const repos = ctx.get().repos;
    if (repos === null) return;
    const created: { label: Label | null } = { label: null };
    const command: Command = {
      label: "New label",
      run: async () => {
        if (created.label === null) {
          created.label = await repos.boards.createLabel({ boardId: label.boardId, text: label.text, x: label.x, y: label.y, w: label.w, h: label.h });
        } else {
          await repos.boards.restoreLabel(created.label);
        }
      },
      undo: async () => {
        const saved = created.label;
        if (saved === null) return;
        await repos.boards.deleteLabel(saved.id);
      },
    };
    await runCommand(ctx, command);
    const saved = created.label;
    if (saved !== null) {
      ctx.get().selectLabels([saved.id]);
      ctx.get().setEditingLabelId(saved.id);
    }
  }

  async function createLabelAt(position: Position): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null || state.board === null) return;
      await runCreateCommand({
        boardId: state.board.id,
        text: "Label",
        x: position.x,
        y: position.y,
        w: LABEL_WIDTH,
        h: LABEL_HEIGHT,
        rotation: 0,
        color: null,
        textColor: null,
        fontSize: LABEL_DEFAULT_FONT_SIZE,
        pinned: false,
      });
    });
  }

  async function createLabelFromSelection(): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null || state.board === null) return;
      const selected = selectedPlacements(state);
      const box = boundingBox(selected.map((placement) => cardRect(placement, state.frames, heightOf(state, placement.id))));
      if (box === null) {
        notify("Select cards to label");
        return;
      }
      await runCreateCommand({
        boardId: state.board.id,
        text: "Label",
        x: box.x + box.w / 2 - LABEL_WIDTH / 2,
        y: box.y - LABEL_HEIGHT - GAP,
        w: LABEL_WIDTH,
        h: LABEL_HEIGHT,
        rotation: 0,
        color: null,
        textColor: null,
        fontSize: LABEL_DEFAULT_FONT_SIZE,
        pinned: false,
      });
    });
  }

  async function moveLabel(labelId: string, position: Position): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      if (label.x === position.x && label.y === position.y) return;
      const command: Command = {
        label: "Move label",
        run: async () => {
          await repos.boards.updateLabel(labelId, { x: position.x, y: position.y });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { x: label.x, y: label.y });
        },
      };
      await runCommand(ctx, command, true);
    });
  }

  async function resizeLabel(labelId: string, rect: { x: number; y: number; w: number; h: number }): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      const next = {
        x: rect.x,
        y: rect.y,
        w: Math.max(LABEL_MIN_WIDTH, Math.round(rect.w)),
        h: Math.max(LABEL_MIN_HEIGHT, Math.round(rect.h)),
      };
      // The text follows the box: it scales with the side the text stands against
      // (the box height when horizontal, the box width when the label is vertical).
      const vertical = label.rotation % 180 !== 0;
      const scale = vertical ? next.w / label.w : next.h / label.h;
      const fontSize = Math.min(LABEL_MAX_FONT_SIZE, Math.max(LABEL_MIN_FONT_SIZE, Math.round(label.fontSize * scale * 10) / 10));
      if (label.x === next.x && label.y === next.y && label.w === next.w && label.h === next.h && label.fontSize === fontSize) return;
      const command: Command = {
        label: "Resize label",
        run: async () => {
          await repos.boards.updateLabel(labelId, { ...next, fontSize });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { x: label.x, y: label.y, w: label.w, h: label.h, fontSize: label.fontSize });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function rotateLabel(labelId: string, turn: -1 | 1): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      // The box swaps w and h, so the axis-aligned rect keeps covering the text.
      const rotation = (label.rotation + turn * 90 + 360) % 360;
      const command: Command = {
        label: "Rotate label",
        run: async () => {
          await repos.boards.updateLabel(labelId, { rotation, w: label.h, h: label.w });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { rotation: label.rotation, w: label.w, h: label.h });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setLabelText(labelId: string, text: string): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      const next = text.trim() === "" ? "Label" : text.trim();
      if (label.text === next) return;
      const command: Command = {
        label: "Rename label",
        run: async () => {
          await repos.boards.updateLabel(labelId, { text: next });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { text: label.text });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setLabelTextColor(labelId: string, color: SurfaceColor | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      const command: Command = {
        label: "Set label text color",
        run: async () => {
          await repos.boards.updateLabel(labelId, { textColor: color });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { textColor: label.textColor });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setLabelPinned(labelId: string, pinned: boolean): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      const command: Command = {
        label: pinned ? "Pin label" : "Unpin label",
        run: async () => {
          await repos.boards.updateLabel(labelId, { pinned });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { pinned: label.pinned });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function setLabelColor(labelId: string, color: SurfaceColor | null): Promise<void> {
    await guard(ctx, async () => {
      const repos = ctx.get().repos;
      const label = repos === null ? undefined : labelOf(ctx.get(), labelId);
      if (repos === null || label === undefined) return;
      const command: Command = {
        label: "Set label color",
        run: async () => {
          await repos.boards.updateLabel(labelId, { color });
        },
        undo: async () => {
          await repos.boards.updateLabel(labelId, { color: label.color });
        },
      };
      await runCommand(ctx, command);
    });
  }

  async function deleteLabels(labelIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      const repos = state.repos;
      if (repos === null) return;
      const labels = labelIds
        .map((id) => labelOf(state, id))
        .filter((label): label is Label => label !== undefined);
      if (labels.length === 0) return;
      const command: Command = {
        label: "Delete label",
        run: async () => {
          for (const label of labels) await repos.boards.deleteLabel(label.id);
        },
        undo: async () => {
          for (const label of labels) await repos.boards.restoreLabel(label);
        },
      };
      await runCommand(ctx, command);
      notify(labels.length === 1 ? "Label deleted" : `${labels.length} labels deleted`, undoAction(ctx));
    });
  }

  /** Follows the label to its board, then selects, centers and opens the text editor. */
  async function openLabel(label: Label): Promise<void> {
    await guard(ctx, async () => {
      const state = ctx.get();
      if (state.repos === null) return;
      if (state.board?.id !== label.boardId) await state.switchBoard(label.boardId);
      ctx.get().selectLabels([label.id]);
      ctx.set({
        centerRequest: { nodeId: `label:${label.id}`, nonce: Date.now() },
        editingLabelId: label.pinned ? null : label.id,
      });
    });
  }

  return {
    selectLabels,
    setEditingLabelId,
    createLabelAt,
    createLabelFromSelection,
    moveLabel,
    resizeLabel,
    rotateLabel,
    setLabelText,
    setLabelColor,
    setLabelTextColor,
    setLabelPinned,
    deleteLabels,
    openLabel,
  };
}
