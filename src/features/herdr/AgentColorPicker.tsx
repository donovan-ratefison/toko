// Popover content to choose the color of an agent. The caller gives the Popover and its trigger or anchor.
import type { SyntheticEvent } from "react";
import { useAppStore } from "@/app/store";
import type { SurfaceColor } from "@/domain/types";
import { ColorPicker } from "@/features/common/ColorPicker";
import { PopoverContent } from "@/ui/popover";

/** The content is a portal, but React events still bubble to the row or the window header: no drag there. */
function stop(event: SyntheticEvent): void {
  event.stopPropagation();
}

export function AgentColorContent({
  hostId,
  paneId,
  color,
  onDone,
}: {
  hostId: string;
  paneId: string;
  color: SurfaceColor | null;
  onDone(): void;
}) {
  const setAgentColor = useAppStore((s) => s.setAgentColor);
  return (
    <PopoverContent
      align="start"
      aria-label="Agent color"
      data-testid="agent-color-popover"
      className="w-auto p-0"
      onPointerDown={stop}
      onDoubleClick={stop}
      onContextMenu={(event) => {
        event.preventDefault();
        stop(event);
      }}
    >
      <ColorPicker
        value={color}
        allowNone={false}
        onChange={(next) => {
          if (next !== null) setAgentColor(hostId, paneId, next);
          onDone();
        }}
      />
    </PopoverContent>
  );
}
