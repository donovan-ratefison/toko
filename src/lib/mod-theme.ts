// The data of the mod event "theme" (change view-mods), for the desktop and the phone page: no store import here.

const THEME_COLORS = ["background", "foreground", "card", "primary", "primary-foreground", "muted", "muted-foreground", "border", "accent", "destructive"];

/** The data of the theme event, from the computed CSS variables of the page. */
export function themeData(): { mode: "light" | "dark"; colorTheme: string; colors: Record<string, string> } {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  return {
    mode: root.classList.contains("dark") ? "dark" : "light",
    colorTheme: root.dataset.colorTheme ?? "",
    colors: Object.fromEntries(THEME_COLORS.map((key) => [key, style.getPropertyValue(`--${key}`).trim()])),
  };
}
