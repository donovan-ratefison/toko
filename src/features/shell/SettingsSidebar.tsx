// Settings sections sidebar: replaces the app sidebar while the settings page shows
// (change bots-openrouter, round 2). Same width and resize handle as the app sidebar.
import { Bell, Bot, Database, Info, Palette, Puzzle, Settings2, Smartphone, SquareTerminal, Tags, Terminal, ToggleRight, type LucideIcon } from "lucide-react";
import { featureOn } from "@/app/selectors";
import type { AppState } from "@/app/state";
import { useShallow } from "zustand/react/shallow";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { ResizeHandle } from "@/features/common/ResizeHandle";
import { GoBackButton } from "./GoBackButton";
import { useSidebarWidth } from "./sidebar-width";

type ShownState = Pick<AppState, "settings">;

// on: the section shows only when its feature or integration is on in Settings > Features (change feature-switches).
const SECTIONS: { id: string; label: string; icon: LucideIcon; on?: (state: ShownState) => boolean }[] = [
  { id: "general", label: "General", icon: Settings2 },
  { id: "features", label: "Features", icon: ToggleRight },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "tags", label: "Tags", icon: Tags },
  { id: "ai", label: "AI integration", icon: Bot, on: (s) => featureOn(s, "robots") },
  { id: "direct", label: "Direct agents", icon: Terminal, on: (s) => s.settings.herdr.direct.enabled },
  { id: "herdr", label: "Herdr", icon: SquareTerminal, on: (s) => s.settings.herdr.enabled },
  { id: "hc", label: "Herdr 2", icon: SquareTerminal, on: (s) => s.settings.herdr.hc.enabled },
  { id: "mobile", label: "Mobile access", icon: Smartphone, on: (s) => s.settings.mobile.enabled },
  { id: "mods", label: "Mods", icon: Puzzle, on: (s) => featureOn(s, "mods") },
  { id: "data", label: "Data", icon: Database },
  { id: "about", label: "About", icon: Info },
];

/** The section shows in the sidebar. An unknown id: false. */
export function settingsSectionOn(state: ShownState, id: string): boolean {
  const item = SECTIONS.find((section) => section.id === id);
  return item !== undefined && (item.on === undefined || item.on(state));
}

export function SettingsSidebar() {
  // As SettingsPage: a section that is off shows Features.
  const section = useAppStore((s) => (settingsSectionOn(s, s.settingsSection) ? s.settingsSection : "features"));
  const setSettingsSection = useAppStore((s) => s.setSettingsSection);
  const sections = useAppStore(useShallow((s) => SECTIONS.filter((item) => item.on === undefined || item.on(s))));
  const { width, resize } = useSidebarWidth();

  return (
    <aside
      data-testid="settings-sidebar"
      style={{ width }}
      className="relative flex shrink-0 flex-col border-r border-border bg-background"
    >
      <div className="border-b border-border p-3">
        <p className="px-2 text-sm font-medium">Settings</p>
      </div>
      <div className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
        {sections.map((item) => {
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`settings-tab-${item.id}`}
              data-state={active ? "active" : "inactive"}
              aria-current={active ? "page" : undefined}
              onClick={() => setSettingsSection(item.id)}
              className={cn(
                "flex h-8 w-full items-center gap-2 rounded-md px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              <item.icon aria-hidden className="size-3.5 shrink-0" />
              {item.label}
            </button>
          );
        })}
      </div>
      <div className="border-t border-border p-3">
        <GoBackButton testId="settings-go-back" className="w-full" />
      </div>
      <ResizeHandle {...resize} />
    </aside>
  );
}
