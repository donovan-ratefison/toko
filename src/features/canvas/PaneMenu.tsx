// Context menu of the empty canvas (design 8.7, feedback-1 6.2).
import { useAppStore } from "@/app/store";
import type { Position } from "@/domain/layout";
import { Kbd } from "@/features/common/Kbd";
import { fittedImageSize, pickImageFiles } from "@/features/common/image-pick";
import { readDataUrls } from "@/features/common/image-paste";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/ui/dropdown-menu";
import { MenuShell, useSteadyAnchor } from "@/features/common/menu-shell";

export interface PaneMenuAnchor {
  x: number;
  y: number;
  /** Flow position of the pointer: where the card is created. */
  flow: Position;
}

interface PaneMenuProps {
  anchor: PaneMenuAnchor | null;
  onClose: () => void;
}

export function PaneMenu({ anchor, onClose }: PaneMenuProps) {
  const steadyAnchor = useSteadyAnchor(anchor);
  const active = useAppStore((state) => state.boardHighlight);
  const hasLastSelected = useAppStore((state) => state.placements.some((item) => item.id === state.lastSelectedPlacementId));
  return (
    <MenuShell
      open={anchor !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      steady={steadyAnchor}
      testId="pane-menu"
      widthClass="w-60"
    >
      <DropdownMenuItem
        data-testid="menu-new-card"
        onSelect={() => {
          if (anchor === null) return;
          void useAppStore.getState().createCardAt(anchor.flow);
          onClose();
        }}
      >
        New card here
        <span className="ml-auto flex items-center gap-1">
          <Kbd>N</Kbd>
        </span>
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="menu-create-frame"
        onSelect={() => {
          if (anchor === null) return;
          void useAppStore.getState().createFrameAt(anchor.flow);
          onClose();
        }}
      >
        Create frame
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="menu-add-label"
        onSelect={() => {
          if (anchor === null) return;
          void useAppStore.getState().createLabelAt(anchor.flow);
          onClose();
        }}
      >
        Add label
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="menu-add-image"
        onSelect={() => {
          if (anchor === null) return;
          const at = anchor.flow;
          onClose();
          void pickImageFiles().then(async (files) => {
            if (files.length === 0) return;
            const dataUrls = await readDataUrls(files);
            const images = await Promise.all(dataUrls.map(async (dataUrl) => ({ dataUrl, ...(await fittedImageSize(dataUrl)) })));
            void useAppStore.getState().createBoardImages(images, at);
          });
        }}
      >
        Add image...
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="menu-go-to-last-selected"
        disabled={!hasLastSelected}
        onSelect={() => {
          useAppStore.getState().goToLastSelected();
          onClose();
        }}
      >
        Go to last selected
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="menu-highlight-open"
        onSelect={() => {
          useAppStore.getState().setHighlightPanelOpen(true);
          onClose();
        }}
      >
        Highlight...
      </DropdownMenuItem>
      {active !== null && (
        <DropdownMenuItem
          data-testid="menu-highlight-clear"
          onSelect={() => {
            useAppStore.getState().clearBoardHighlight();
            onClose();
          }}
        >
          Clear highlight
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        data-testid="menu-share-board"
        onSelect={() => {
          void useAppStore.getState().exportBoardJson();
          onClose();
        }}
      >
        Share board
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="menu-board-settings"
        onSelect={() => {
          useAppStore.getState().openBoardSettings(useAppStore.getState().board?.id ?? "");
          onClose();
        }}
      >
        Board settings
      </DropdownMenuItem>
      <DropdownMenuItem
        data-testid="menu-tidy-up"
        onSelect={() => {
          useAppStore.getState().openTidy();
          onClose();
        }}
      >
        Tidy up
      </DropdownMenuItem>
    </MenuShell>
  );
}
