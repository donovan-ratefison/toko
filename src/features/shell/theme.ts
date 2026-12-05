// Resolved theme: "system" follows prefers-color-scheme. The "dark" class and the
// color theme attribute are kept in sync here; main.tsx sets them early to avoid
// a flash.
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";

type ResolvedTheme = "light" | "dark";

export function useResolvedTheme(): ResolvedTheme {
  const theme = useAppStore((s) => s.settings.theme);
  const colorTheme = useAppStore((s) => s.settings.colorTheme);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
  }, [resolved]);

  useEffect(() => {
    document.documentElement.dataset.colorTheme = colorTheme;
  }, [colorTheme]);

  return resolved;
}
