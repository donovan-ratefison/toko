// Context menu of a label: edit, color, rotate, delete (change board-labels).
import { Pin, PinOff, RotateCcw, RotateCw, Trash2, Type } from "lucide-react";
import { useAppStore } from "@/app/store";
import { ColorPicker } from "@/features/common/ColorPicker";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/ui/dropdown-menu";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";
import type { LabelMenuAnchor } from "./use-canvas-menus";

interface LabelMenuProps {
  anchor: LabelMenuAnchor | null;
  onClose: () => void;
}

export function LabelMenu({ anchor, onClose }: LabelMenuProps) {
  const steadyAnchor = useSteadyAnchor(anchor);
  const label = useAppStore((state) => (anchor === null ? undefined : state.labels.find((item) => item.id === anchor.labelId)));
  const actions = {
    setEditingLabelId: useAppStore((state) => state.setEditingLabelId),
    setLabelColor: useAppStore((state) => state.setLabelColor),
    setLabelTextColor: useAppStore((state) => state.setLabelTextColor),
    setLabelPinned: useAppStore((state) => state.setLabelPinned),
    rotateLabel: useAppStore((state) => state.rotateLabel),
    deleteLabels: useAppStore((state) => state.deleteLabels),
  };
  return (
    <MenuShell
      open={anchor !== null && label !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      steady={steadyAnchor}
      testId="label-menu"
      widthClass="w-48"
    >
      {label !== undefined && (
        <>
          <DropdownMenuItem
            data-testid="label-menu-edit"
            disabled={label.pinned}
            onSelect={() => {
              actions.setEditingLabelId(label.id);
              onClose();
            }}
          >
            <Type />
            Edit
          </DropdownMenuItem>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-testid="label-menu-text-color">Text color</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="p-1">
              <ColorPicker value={label.textColor} onChange={(color) => void actions.setLabelTextColor(label.id, color)} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger data-testid="label-menu-color">Background</DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="p-1">
              <ColorPicker value={label.color} onChange={(color) => void actions.setLabelColor(label.id, color)} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem
            data-testid="label-menu-rotate-left"
            disabled={label.pinned}
            onSelect={() => {
              void actions.rotateLabel(label.id, -1);
              onClose();
            }}
          >
            <RotateCcw />
            Rotate left
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="label-menu-rotate-right"
            disabled={label.pinned}
            onSelect={() => {
              void actions.rotateLabel(label.id, 1);
              onClose();
            }}
          >
            <RotateCw />
            Rotate right
          </DropdownMenuItem>
          <DropdownMenuItem
            data-testid="label-menu-pin"
            onSelect={() => {
              void actions.setLabelPinned(label.id, !label.pinned);
              onClose();
            }}
          >
            {label.pinned ? <PinOff /> : <Pin />}
            {label.pinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            data-testid="label-menu-delete"
            className="text-destructive focus:text-destructive"
            onSelect={() => {
              void actions.deleteLabels([label.id]);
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
