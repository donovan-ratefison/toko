// Features tab of the settings page (change feature-switches): one switch per feature, then one switch per
// integration. A feature or an integration that is off has no entry point (settings tab, button, shortcut, palette
// command). Its data stays. This tab is the only place that turns them on or off.
import type { Feature } from "@/app/state";
import { useAppStore } from "@/app/store";
import { Kbd } from "@/features/common/Kbd";
import { Label } from "@/ui/label";
import { Switch } from "@/ui/switch";

const ITEMS: { id: Feature; label: string; description: string; shortcut?: string }[] = [
  { id: "robots", label: "Robots", description: "The robot dock on the board, and the robot commands of the palette and the card menus." },
  { id: "planner", label: "Planner", description: "A timeline to plan the sends to the agents.", shortcut: "Ctrl Shift S" },
  { id: "mods", label: "Mods", description: "Views, overlays and windows that you add with HTML, CSS and JS.", shortcut: "Ctrl M" },
  { id: "widget", label: "Widget", description: "A small window on top of the other windows, with the fire of the agents.", shortcut: "Ctrl Shift W" },
  { id: "day", label: "Day", description: "The reminders and the time blocks of one day. Send later works without it.", shortcut: "Ctrl J" },
  { id: "stats", label: "Stats", description: "The numbers of the cards, the boards, the tags and the robot runs." },
];

type Integration = "direct" | "herdr" | "hc" | "mobile";

const INTEGRATIONS: { id: Integration; label: string; description: string }[] = [
  { id: "direct", label: "Direct agents", description: "Send cards to claude or pi on this computer, without Herdr." },
  { id: "herdr", label: "Herdr", description: "Send cards to agents and terminals in Herdr." },
  { id: "hc", label: "Herdr 2", description: "Send cards to agents in Herdr 2, on this computer and on your machines." },
  { id: "mobile", label: "Mobile access", description: "Use Toko from your phone." },
];

/** A label, a description and a switch. id: the id and the test id of the switch. */
function SwitchRow({ id, label, description, shortcut, checked, onChange }: {
  id: string;
  label: string;
  description: string;
  shortcut?: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Label htmlFor={id}>{label}</Label>
          {shortcut !== undefined && <Kbd>{shortcut}</Kbd>}
        </div>
        <p id={`${id}-description`} className="text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch id={id} data-testid={id} aria-describedby={`${id}-description`} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function FeaturesTab() {
  const features = useAppStore((s) => s.settings.features);
  const herdr = useAppStore((s) => s.settings.herdr);
  const mobile = useAppStore((s) => s.settings.mobile);
  const setSettings = useAppStore((s) => s.setSettings);
  const startMobileAccess = useAppStore((s) => s.startMobileAccess);
  const stopMobileAccess = useAppStore((s) => s.stopMobileAccess);

  const integrationOn: Record<Integration, boolean> = {
    direct: herdr.direct.enabled,
    herdr: herdr.enabled,
    hc: herdr.hc.enabled,
    mobile: mobile.enabled,
  };
  const setIntegration = (id: Integration, enabled: boolean) => {
    if (id === "mobile") {
      // The server starts or stops with the switch.
      setSettings({ mobile: { ...mobile, enabled } });
      void (enabled ? startMobileAccess() : stopMobileAccess());
    } else if (id === "herdr") setSettings({ herdr: { ...herdr, enabled } });
    else setSettings({ herdr: { ...herdr, [id]: { ...herdr[id], enabled } } });
  };

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-medium">Features</h2>
          <p className="text-xs text-muted-foreground">
            Turn off the features that you do not use. A feature that is off has no button, shortcut or command. Its data
            stays.
          </p>
        </div>
        {ITEMS.map((item) => (
          <SwitchRow
            key={item.id}
            id={`setting-feature-${item.id}`}
            label={item.label}
            description={item.description}
            shortcut={item.shortcut}
            checked={features[item.id]}
            onChange={(checked) => setSettings({ features: { ...features, [item.id]: checked } })}
          />
        ))}
      </section>
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-sm font-medium">Integrations</h2>
          <p className="text-xs text-muted-foreground">
            Turn on the integrations that you use. An integration that is off has no settings tab, no menu and no command.
            Its data stays.
          </p>
        </div>
        {INTEGRATIONS.map((item) => (
          <SwitchRow
            key={item.id}
            id={`setting-integration-${item.id}`}
            label={item.label}
            description={item.description}
            checked={integrationOn[item.id]}
            onChange={(checked) => setIntegration(item.id, checked)}
          />
        ))}
      </section>
    </div>
  );
}
