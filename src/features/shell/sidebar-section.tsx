// Sidebar section header that folds its list, and the "Show all" toggle (UI feedback 2).
import type { ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

export function SectionHeader({
  title,
  collapsed,
  onToggle,
  testId,
  actions,
}: {
  title: string;
  collapsed: boolean;
  onToggle(): void;
  testId: string;
  actions?: ReactNode;
}) {
  const Icon = collapsed ? ChevronRight : ChevronDown;
  return (
    <div className="flex items-center px-3 pb-1 pt-2">
      <button
        type="button"
        data-testid={testId}
        aria-expanded={!collapsed}
        onClick={onToggle}
        className="-ml-1 flex items-center gap-1 rounded px-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon aria-hidden className="size-3" />
        {title}
      </button>
      {actions !== undefined && <div className="ml-auto">{actions}</div>}
    </div>
  );
}

export function ShowAllToggle({
  expanded,
  total,
  onToggle,
  testId,
}: {
  expanded: boolean;
  total: number;
  onToggle(): void;
  testId: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={expanded}
      onClick={onToggle}
      className="mx-3 mt-0.5 flex h-7 items-center rounded-md px-2 text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {expanded ? "Show less" : `Show all (${total})`}
    </button>
  );
}
