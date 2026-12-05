import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { loadSettings } from "./platform/storage";
import { installWindowFrame, setZoom } from "./platform/window";
import { ResizeHandles } from "./features/shell/ResizeHandles";
import { ModWindowApp } from "./features/mods/ModWindowApp";
import "./styles.css";

// Theme and color theme before the first paint, to avoid a flash.
const settings = loadSettings();
document.documentElement.dataset.colorTheme = settings.colorTheme;
if (
  settings.theme === "dark" ||
  (settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
) {
  document.documentElement.classList.add("dark");
}
// A window mod (change view-mods): only the mod page, on a transparent window. No store init, no database.
const modWindow = new URLSearchParams(window.location.search).get("modWindow");
if (modWindow !== null) {
  document.documentElement.style.background = "transparent";
  document.body.style.background = "transparent";
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ModWindowApp id={modWindow} />
    </React.StrictMode>,
  );
} else {
  installWindowFrame();
  // The main window stays hidden until the app loads (platform/splash.ts): the zoom is set before it shows.
  void setZoom(settings.zoom);

  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <App />
      <ResizeHandles />
    </React.StrictMode>,
  );
}
