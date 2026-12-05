import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["dist", "src-tauri", "node_modules", "test-results", "playwright-report", "site/_out", "mods/examples", "mods/template", "mods/template-agents"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    // The website is plain browser JavaScript, with no build step.
    files: ["site/**/*.js"],
    languageOptions: {
      globals: Object.fromEntries(
        ["addEventListener", "document", "fetch", "localStorage", "location", "matchMedia", "navigator", "setTimeout"].map((name) => [name, "readonly"]),
      ),
    },
  },
  {
    // PRD 10.4: Tauri calls stay in src/platform and src/data.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/data/**", "src/platform/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@tauri-apps/*"], message: "Import Tauri only in src/platform or src/data (PRD 10.4)." }] },
      ],
    },
  },
);
