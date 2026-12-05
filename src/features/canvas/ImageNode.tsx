// Board image node: an image on the canvas background, resizable, rotatable by quarter turns (change board-images).
// Like a label: the node box stays axis-aligned, the rotation applies to the image, the resizer stays outside it.
import { memo } from "react";
import { NodeResizer, type NodeProps, type ResizeDragEvent, type ResizeParams } from "@xyflow/react";
import { useAppStore } from "@/app/store";
import { BOARD_IMAGE_MIN } from "@/domain/layout";
import { useSetLiveRect } from "./live-rects";
import { imageIdOf, type ImageFlowNode } from "./use-flow-nodes";

function ImageNodeComponent({ id, data, selected }: NodeProps<ImageFlowNode>) {
  const { image, width, height } = data;
  const imageId = imageIdOf(id);
  const setLiveRect = useSetLiveRect();
  const onResize = (_event: ResizeDragEvent, params: ResizeParams) => {
    // The live rect draws the image while the store still has the old one (no flicker on rebuild).
    setLiveRect(image.id, { x: params.x, y: params.y, w: params.width, h: params.height });
  };
  const onResizeEnd = (_event: ResizeDragEvent, params: ResizeParams) => {
    const rect = { x: params.x, y: params.y, w: params.width, h: params.height };
    void useAppStore.getState().resizeBoardImage(imageId, rect).then(() => setLiveRect(image.id, null));
  };
  // The img keeps its pre-rotation size: a quarter turn swaps the box sides.
  const vertical = image.rotation % 180 !== 0;
  return (
    <div data-testid="image-node" data-image-id={image.id} className="relative h-full w-full">
      {!image.pinned && (
        // keepAspectRatio locks the resize to the image ratio: the box ratio is the image
        // ratio (a quarter turn only swaps the sides).
        <NodeResizer isVisible={selected} minWidth={BOARD_IMAGE_MIN} minHeight={BOARD_IMAGE_MIN} keepAspectRatio onResize={onResize} onResizeEnd={onResizeEnd} />
      )}
      <div
        className="absolute left-1/2 top-1/2 overflow-hidden"
        style={{
          width: vertical ? height : width,
          height: vertical ? width : height,
          transform: `translate(-50%, -50%) rotate(${image.rotation}deg)`,
        }}
      >
        <img src={image.dataUrl} alt="" draggable={false} className="pointer-events-none h-full w-full select-none" />
      </div>
    </div>
  );
}

export const ImageNode = memo(ImageNodeComponent);
