// Minimize, maximize and close buttons at the right of the top bar: the window has no native decoration.
import { useEffect, useState } from "react";
import { Copy, Minus, Square, X } from "lucide-react";
import { closeWindow, hasWindowFrame, minimizeWindow, toggleMaximizeWindow, watchMaximized } from "@/platform/window";
import { cn } from "@/lib/utils";

interface ControlProps {
  label: string;
  testId: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}

function Control({ label, testId, onClick, danger, children }: ControlProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        "flex h-11 w-11 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        danger ? "hover:bg-red-600 hover:text-white" : "hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => watchMaximized(setMaximized), []);
  if (!hasWindowFrame) return null;
  return (
    <div className="ml-1 flex shrink-0 items-center" data-testid="window-controls">
      <Control label="Minimize" testId="window-minimize" onClick={() => void minimizeWindow()}>
        <Minus aria-hidden className="size-4" />
      </Control>
      <Control
        label={maximized ? "Restore" : "Maximize"}
        testId="window-maximize"
        onClick={() => void toggleMaximizeWindow()}
      >
        {maximized ? <Copy aria-hidden className="size-3.5" /> : <Square aria-hidden className="size-3.5" />}
      </Control>
      <Control label="Close" testId="window-close" onClick={() => void closeWindow()} danger>
        <X aria-hidden className="size-4" />
      </Control>
    </div>
  );
}
