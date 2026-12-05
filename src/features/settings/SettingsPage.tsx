// Settings page content (change bots-openrouter, round 2): header with Back, section content.
// The sections list lives in SettingsSidebar, which replaces the app sidebar while settings show.
import { ArrowLeft } from "lucide-react";
import { useAppStore } from "@/app/store";
import { FeaturesTab } from "./FeaturesTab";
import { GeneralTab } from "./GeneralTab";
import { DataTab } from "./DataTab";
import { AppearanceTab } from "./AppearanceTab";
import { AiTab } from "./AiTab";
import { AboutTab } from "./AboutTab";
import { HerdrTab } from "./HerdrTab";
import { HcTab } from "./HcTab";
import { DirectTab } from "./DirectTab";
import { MobileTab } from "./MobileTab";
import { ModsTab } from "./ModsTab";
import { NotificationsTab } from "./NotificationsTab";
import { TagsTab } from "./TagsTab";
import { settingsSectionOn } from "@/features/shell/SettingsSidebar";
import { ScrollArea } from "@/ui/scroll-area";
import { Button } from "@/ui/button";

export function SettingsPage() {
  // A section that is off shows Features, where the user turns it on again.
  const section = useAppStore((s) => (settingsSectionOn(s, s.settingsSection) ? s.settingsSection : "features"));
  const setView = useAppStore((s) => s.setView);

  return (
    <div data-testid="settings-page" className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <Button
          variant="ghost"
          size="icon-xs"
          data-testid="settings-back"
          aria-label="Back to the board"
          onClick={() => setView("board")}
        >
          <ArrowLeft aria-hidden />
        </Button>
        <h1 className="text-base font-medium">Settings</h1>
      </header>
      {section === "tags" ? (
        // The Tags section shows a list and an editor side by side, each with its own scroll: no page scroll.
        <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col px-6 pt-6">
          <TagsTab />
        </div>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="mx-auto w-full max-w-2xl px-6 py-6">
            {section === "general" && <GeneralTab />}
            {section === "features" && <FeaturesTab />}
            {section === "notifications" && <NotificationsTab />}
            {section === "appearance" && <AppearanceTab />}
            {section === "ai" && <AiTab />}
            {section === "direct" && <DirectTab />}
            {section === "herdr" && <HerdrTab />}
            {section === "hc" && <HcTab />}
            {section === "mobile" && <MobileTab />}
            {section === "mods" && <ModsTab />}
            {section === "data" && <DataTab />}
            {section === "about" && <AboutTab />}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
