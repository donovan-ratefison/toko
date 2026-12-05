import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

export default tseslint.config(
  { ignores: ["dist", "src-tauri", "node_modules", "test-results", "playwright-report", "mods/examples", "mods/template", "mods/template-agents"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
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
