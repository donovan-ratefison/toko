// Shared by the app sidebar and the settings sidebar (same width, same resize handle).
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { SIDEBAR_WIDTH } from "@/app/state";

/** Live width while dragging, else the stored width; commit stores it (design 5.3). */
export function useSidebarWidth() {
  const sidebarWidth = useAppStore((s) => s.settings.sidebarWidth);
  const setSettings = useAppStore((s) => s.setSettings);
  const [liveWidth, setLiveWidth] = useState<number | null>(null);
  const width = liveWidth ?? sidebarWidth;
  const resize = {
    edge: "right" as const,
    width,
    min: SIDEBAR_WIDTH.min,
    max: SIDEBAR_WIDTH.max,
    label: "Resize sidebar",
    testId: "sidebar-resize",
    onResize: setLiveWidth,
    onCommit: (next: number) => {
      setLiveWidth(null);
      setSettings({ sidebarWidth: next });
    },
  };
  return { width, resize };
}
