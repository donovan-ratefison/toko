// Frame node: background color, constrained resize and drop target ring (design 8.6, feedback-1 6.9 to 6.12).
import { memo } from "react";
import { NodeResizer, type NodeProps, type ResizeDragEvent, type ResizeParams } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import { FRAME_HEADER, FRAME_MIN_WIDTH } from "@/domain/layout";
import { cn } from "@/lib/utils";
import { FRAME_SURFACE_CLASS } from "@/features/common/surface-colors";
import { DropMarker, FrameHeader } from "./frame-header";
import { useDropTarget } from "./drop-target";
import { useSetLiveRect } from "./live-rects";
import type { FrameFlowNode } from "./use-flow-nodes";

function FrameNodeComponent({ data, selected }: NodeProps<FrameFlowNode>) {
  const { frame, cards, width } = data;
  const setLiveRect = useSetLiveRect();
  const resizeFrame = useAppStore((state) => state.resizeFrame);
  const target = useDropTarget();
  const isTarget = target !== null && target.kind === "frame" && target.frameId === frame.id;
  const onResize = (_event: ResizeDragEvent, params: ResizeParams) => {
    // The members reflow at once, and a node rebuild keeps the resizer rect.
    setLiveRect(frame.id, { x: params.x, y: params.y, w: params.width, h: params.height });
  };
  const onResizeEnd = (_event: ResizeDragEvent, params: ResizeParams) => {
    const rect = { x: params.x, y: params.y, w: params.width, h: params.height };
    // Keep the live rect until the store has the new rect: clearing it first flashes the old frame.
    void resizeFrame(frame.id, rect).then(() => setLiveRect(frame.id, null));
  };
  return (
    <div
      data-testid="frame-node"
      data-frame-id={frame.id}
      className={cn(
        "h-full w-full rounded-lg border border-dashed border-border",
        frame.color === null ? "bg-muted/40" : FRAME_SURFACE_CLASS[frame.color],
        isTarget && "ring-2 ring-muted-foreground/30",
      )}
    >
      <NodeResizer
        isVisible={selected && !frame.collapsed}
        minWidth={FRAME_MIN_WIDTH}
        minHeight={FRAME_HEADER}
        onResize={onResize}
        onResizeEnd={onResizeEnd}
      />
      <FrameHeader frame={frame} cards={cards} />
      {!frame.collapsed && <DropMarker frame={frame} count={cards.length} width={width} heights={data.heights} widths={data.widths} />}
    </div>
  );
}

export const FrameNode = memo(FrameNodeComponent);
