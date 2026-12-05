// Entry of the phone page (mobile.html, change mobile-access). The desktop app entry is src/main.tsx.
import React from "react";
import ReactDOM from "react-dom/client";
import { MobileApp } from "./MobileApp";
import "@/styles.css";

// The theme follows the phone.
const dark = window.matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => document.documentElement.classList.toggle("dark", dark.matches);
applyTheme();
dark.addEventListener("change", applyTheme);

// Only the build: in dev the worker would also serve the desktop app of the same origin.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  void navigator.serviceWorker.register("/mobile-sw.js").catch(() => {
    // No offline page: the page still works online.
  });
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MobileApp />
  </React.StrictMode>,
);
