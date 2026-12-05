// Context menu of a board image: rotate, pin, delete (change board-images).
import { Pin, PinOff, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/ui/dropdown-menu";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import type { ImageMenuAnchor } from "./use-canvas-menus";

interface ImageMenuProps {
  anchor: ImageMenuAnchor | null;
  onClose: () => void;
}

export function ImageMenu({ anchor, onClose }: ImageMenuProps) {
  const steadyAnchor = useSteadyAnchor(anchor);
  const image = useAppStore((state) => (anchor === null ? undefined : state.boardImages.find((item) => item.id === anchor.imageId)));
  return (
    <MenuShell
      open={anchor !== null && image !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      steady={steadyAnchor}
      testId="image-menu"
      widthClass="w-48"
    >
      {image !== undefined && (
        <>
          <DropdownMenuItem
            data-testid="image-menu-rotate-left"
            disabled={image.pinned}
            onSelect={() => {
              void useAppStore.getState().rotateBoardImage(image.id, -1);
              onClose();
            }}
          >
            <RotateCcw />
            Rotate left
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="image-menu-rotate-right"
            disabled={image.pinned}
            onSelect={() => {
              void useAppStore.getState().rotateBoardImage(image.id, 1);
              onClose();
            }}
          >
            <RotateCw />
            Rotate right
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="image-menu-pin"
            onSelect={() => {
              void useAppStore.getState().setBoardImagePinned(image.id, !image.pinned);
              onClose();
            }}
          >
            {image.pinned ? <PinOff /> : <Pin />}
            {image.pinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="image-menu-delete"
            className="text-destructive focus:text-destructive"
            onSelect={() => {
              void useAppStore.getState().deleteBoardImages([image.id]);
              onClose();
            }}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </>
      )}
    </MenuShell>
  );
}
