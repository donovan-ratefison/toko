// Label node: free colored text on the canvas, resizable, rotatable by quarter turns (change board-labels).
// The node box stays axis-aligned: the rotation applies to the text content, the resizer stays outside it.
import { memo, useEffect, useRef } from "react";
import { NodeResizer, type NodeProps, type ResizeDragEvent, type ResizeParams } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import type { Label } from "@/domain/types";
import { LABEL_MAX_FONT_SIZE, LABEL_MIN_FONT_SIZE, LABEL_MIN_HEIGHT, LABEL_MIN_WIDTH } from "@/domain/layout";
import { cn } from "@/lib/utils";
import { FRAME_SURFACE_CLASS, LABEL_TEXT_CLASS } from "@/features/common/surface-colors";
import { useSetLiveRect } from "./live-rects";
import { labelIdOf, type LabelFlowNode } from "./use-flow-nodes";

function LabelTextEditor({ labelId, text, label }: { labelId: string; text: string; label: Label }) {
  const setEditingLabelId = useAppStore((state) => state.setEditingLabelId);
  const setLabelText = useAppStore((state) => state.setLabelText);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  const save = (value: string) => {
    void setLabelText(labelId, value);
    setEditingLabelId(null);
  };
  return (
    // A textarea wraps like the label itself: the full text stays visible while editing.
    <textarea
      ref={inputRef}
      data-testid="label-text-input"
      defaultValue={text}
      rows={1}
      className={cn(
        "nodrag nowheel h-full w-full resize-none overflow-hidden rounded-md border border-ring bg-background px-1.5 py-0.5 text-center font-semibold leading-tight outline-none",
        label.textColor === null ? "text-foreground" : LABEL_TEXT_CLASS[label.textColor],
      )}
      style={{ fontSize: `${label.fontSize}px` }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setEditingLabelId(null);
        // Labels wrap, they hold no line breaks: Enter saves like the single-line input did.
        if (event.key === "Enter") {
          event.preventDefault();
          save(event.currentTarget.value);
        }
      }}
      onBlur={(event) => save(event.currentTarget.value)}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

function LabelNodeComponent({ id, data, selected }: NodeProps<LabelFlowNode>) {
  const { label, width, height } = data;
  const labelId = labelIdOf(id);
  const setLiveRect = useSetLiveRect();
  const editingLabelId = useAppStore((state) => state.editingLabelId);
  const resizeLabel = useAppStore((state) => state.resizeLabel);
  const isEditing = editingLabelId === label.id;
  const onResize = (_event: ResizeDragEvent, params: ResizeParams) => {
    // The live rect draws the label while the store still has the old one (no flicker on rebuild).
    setLiveRect(label.id, { x: params.x, y: params.y, w: params.width, h: params.height });
  };
  const onResizeEnd = (_event: ResizeDragEvent, params: ResizeParams) => {
    const rect = { x: params.x, y: params.y, w: params.width, h: params.height };
    void resizeLabel(labelId, rect).then(() => setLiveRect(label.id, null));
  };
  // The content keeps its pre-rotation size: a quarter turn swaps the box sides.
  const vertical = label.rotation % 180 !== 0;
  // Live font: while the pointer is down, the box comes from the live rect, and the font
  // follows the same ratio the commit will store (change board-labels).
  const scale = vertical ? width / label.w : height / label.h;
  const fontSize = Math.min(LABEL_MAX_FONT_SIZE, Math.max(LABEL_MIN_FONT_SIZE, label.fontSize * scale));
  return (
    <div
      data-testid="label-node"
      data-label-id={label.id}
      className={cn("relative h-full w-full rounded-md", label.color === null ? "bg-transparent" : FRAME_SURFACE_CLASS[label.color], selected && "ring-2 ring-muted-foreground/40")}
    >
      {!label.pinned && (
        <NodeResizer isVisible={selected} minWidth={LABEL_MIN_WIDTH} minHeight={LABEL_MIN_HEIGHT} onResize={onResize} onResizeEnd={onResizeEnd} />
      )}
      <div
        className="absolute left-1/2 top-1/2 flex items-center justify-center"
        style={{
          width: vertical ? height : width,
          height: vertical ? width : height,
          transform: `translate(-50%, -50%) rotate(${label.rotation}deg)`,
        }}
      >
        {isEditing ? (
          <LabelTextEditor labelId={label.id} text={label.text} label={label} />
        ) : (
          <p
            data-testid="label-text"
            className={cn(
              "max-h-full w-full overflow-hidden px-1.5 text-center font-semibold leading-tight [overflow-wrap:anywhere]",
              label.textColor === null ? "text-foreground/90" : LABEL_TEXT_CLASS[label.textColor],
            )}
            style={{ fontSize: `${fontSize}px` }}
          >
            {label.text}
          </p>
        )}
      </div>
    </div>
  );
}

export const LabelNode = memo(LabelNodeComponent);
