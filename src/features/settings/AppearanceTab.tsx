// Appearance tab of the settings page: mode, zoom, color theme, board background (design 4).
import { Check } from "lucide-react";
import type { CanvasBackground, ColorTheme, Theme, ZoomLevel } from "@/app/state";
import { COLOR_THEMES, ZOOM_LEVELS } from "@/app/state";
import { useAppStore } from "@/app/store";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";

const THEME_LABELS: Record<ColorTheme, string> = {
  default: "Default",
  ayu: "Ayu",
  gruvbox: "Gruvbox",
  bamboo: "Bamboo",
  dracula: "Dracula",
};

const TILE_SWATCHES = ["--swatch-red", "--swatch-yellow", "--swatch-green", "--swatch-blue"] as const;

function ModeSection() {
  const theme = useAppStore((s) => s.settings.theme);
  const setSettings = useAppStore((s) => s.setSettings);
  // One control: the section title is its label, no second label on a row.
  return (
    <section className="flex items-center justify-between gap-4">
      <div>
        <h2 id="setting-theme-label" className="text-sm font-medium">Mode</h2>
        <p className="text-xs text-muted-foreground">Light, dark, or the same as the system.</p>
      </div>
      <Select value={theme} onValueChange={(value) => setSettings({ theme: value as Theme })}>
        <SelectTrigger aria-labelledby="setting-theme-label" size="sm" data-testid="setting-theme" className="w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="system">System</SelectItem>
          <SelectItem value="light">Light</SelectItem>
          <SelectItem value="dark">Dark</SelectItem>
        </SelectContent>
      </Select>
    </section>
  );
}

function ZoomSection() {
  const zoom = useAppStore((s) => s.settings.zoom);
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <section className="flex items-center justify-between gap-4">
      <div>
        <h2 id="setting-zoom-label" className="text-sm font-medium">Zoom</h2>
        <p className="text-xs text-muted-foreground">
          Size of the whole interface. Ctrl+= zooms in, Ctrl+- zooms out, Ctrl+0 resets to 100%.
        </p>
      </div>
      <Select value={String(zoom)} onValueChange={(value) => setSettings({ zoom: Number(value) as ZoomLevel })}>
        <SelectTrigger aria-labelledby="setting-zoom-label" size="sm" data-testid="setting-zoom" className="w-32 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ZOOM_LEVELS.map((level) => (
            <SelectItem key={level} value={String(level)}>
              {level}%
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </section>
  );
}

function ThemeTile({
  name,
  selected,
  onSelect,
}: {
  name: ColorTheme;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={`setting-color-theme-${name}`}
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "rounded-lg border p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-primary ring-1 ring-primary" : "border-border hover:border-muted-foreground/40",
      )}
    >
      <div data-color-theme={name} className="flex flex-col gap-1.5 rounded-md bg-canvas p-2">
        <div className="flex flex-col gap-1 rounded border border-border bg-card p-1.5">
          <div className="h-1.5 w-3/4 rounded-full bg-foreground/70" />
          <div className="h-1.5 w-1/2 rounded-full bg-muted-foreground/50" />
        </div>
        <div className="flex gap-1">
          {TILE_SWATCHES.map((swatch) => (
            <span
              key={swatch}
              className="size-2 rounded-full"
              style={{ backgroundColor: `var(${swatch})` }}
            />
          ))}
        </div>
        <div className="h-1.5 w-8 rounded-full bg-primary" />
      </div>
      <div className="flex items-center justify-between px-1 pt-1.5 pb-0.5 text-xs font-medium">
        {THEME_LABELS[name]}
        {selected && <Check aria-hidden className="size-3.5" />}
      </div>
    </button>
  );
}

function ColorThemeSection() {
  const colorTheme = useAppStore((s) => s.settings.colorTheme);
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-medium">Theme</h2>
        <p className="text-xs text-muted-foreground">Colors of the interface and the boards.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {COLOR_THEMES.map((name) => (
          <ThemeTile
            key={name}
            name={name}
            selected={name === colorTheme}
            onSelect={() => setSettings({ colorTheme: name })}
          />
        ))}
      </div>
    </section>
  );
}

function CanvasBackgroundSection() {
  const canvasBackground = useAppStore((s) => s.settings.canvasBackground);
  const setSettings = useAppStore((s) => s.setSettings);
  return (
    <section className="flex items-center justify-between gap-4">
      <div>
        <h2 id="setting-canvas-background-label" className="text-sm font-medium">Default board background</h2>
        <p className="text-xs text-muted-foreground">Default for new boards. Each board keeps its own background, set in its board settings.</p>
      </div>
      <Select
        value={canvasBackground}
        onValueChange={(value) => setSettings({ canvasBackground: value as CanvasBackground })}
      >
        <SelectTrigger
          aria-labelledby="setting-canvas-background-label"
          size="sm"
          data-testid="setting-canvas-background"
          className="w-32"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="dots">Dots</SelectItem>
          <SelectItem value="blueprint">Blueprint</SelectItem>
          <SelectItem value="notebook">Notebook</SelectItem>
        </SelectContent>
      </Select>
    </section>
  );
}

export function AppearanceTab() {
  return (
    <div className="flex flex-col gap-8">
      <ModeSection />
      <ZoomSection />
      <ColorThemeSection />
      <CanvasBackgroundSection />
    </div>
  );
}
