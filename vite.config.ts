/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },

  // lucide-react/dynamic maps each icon name to a lazy import. When the dev server optimizes it together with
  // lucide-react, each of the about 1850 icons goes in its own chunk, and lucide-react.js imports all these chunks:
  // the page loaded 1844 modules at each start. Not optimized, it loads an icon only when a robot face shows it.
  optimizeDeps: { exclude: ["lucide-react/dynamic"] },

  // Tauri: keep Rust errors visible, use a fixed port, do not watch src-tauri.
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },

  // Two pages: the desktop app and the phone page (change mobile-access), served by the desktop over HTTPS.
  build: {
    rollupOptions: { input: { main: "index.html", mobile: "mobile.html" } },
  },

  test: {
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
