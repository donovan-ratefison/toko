import { newId, nowIso } from "@/domain/ids";
import type { BoardRepository, LabelPatch, NewLabelInput } from "@/data/repositories";
import { LABEL_DEFAULT_FONT_SIZE } from "@/domain/layout";
import type { Label } from "@/domain/types";
import { clone, requireBoard, requireLabel, type MemoryStore } from "./memory-store";

export type LabelQueries = Pick<BoardRepository, "listLabels" | "createLabel" | "updateLabel" | "deleteLabel" | "restoreLabel">;

export function createLabelQueries(store: MemoryStore): LabelQueries {
  async function listLabels(boardId: string): Promise<Label[]> {
    requireBoard(store, boardId);
    return [...store.labels.values()]
      .filter((label) => label.boardId === boardId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
      .map(clone);
  }

  async function createLabel(input: NewLabelInput): Promise<Label> {
    requireBoard(store, input.boardId);
    const label: Label = {
      id: newId(),
      boardId: input.boardId,
      text: input.text,
      x: input.x,
      y: input.y,
      w: input.w,
      h: input.h,
      rotation: 0,
      color: null,
      textColor: null,
      fontSize: LABEL_DEFAULT_FONT_SIZE,
      pinned: false,
      createdAt: nowIso(),
    };
    store.labels.set(label.id, label);
    return clone(label);
  }

  async function updateLabel(id: string, patch: LabelPatch): Promise<Label> {
    const label = requireLabel(store, id);
    if (patch.text !== undefined) label.text = patch.text;
    if (patch.x !== undefined) label.x = patch.x;
    if (patch.y !== undefined) label.y = patch.y;
    if (patch.w !== undefined) label.w = patch.w;
    if (patch.h !== undefined) label.h = patch.h;
    if (patch.rotation !== undefined) label.rotation = patch.rotation;
    if (patch.color !== undefined) label.color = patch.color;
    if (patch.textColor !== undefined) label.textColor = patch.textColor;
    if (patch.fontSize !== undefined) label.fontSize = patch.fontSize;
    if (patch.pinned !== undefined) label.pinned = patch.pinned;
    return clone(label);
  }

  async function deleteLabel(id: string): Promise<void> {
    requireLabel(store, id);
    store.labels.delete(id);
  }

  async function restoreLabel(label: Label): Promise<void> {
    store.labels.set(label.id, clone(label));
  }

  return { listLabels, createLabel, updateLabel, deleteLabel, restoreLabel };
}
