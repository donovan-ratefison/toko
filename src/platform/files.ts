// Save and open text files: native dialog on the desktop, download and file input in the browser.
import { isTauri } from "@tauri-apps/api/core";
import type { OpenFileOptions, SaveFileOptions } from "./index";

function dialogFilter(name: string, extension: string) {
  return [{ name, extensions: [extension] }];
}

/** The bytes of a base64 data URL. */
function dataUrlBytes(dataUrl: string): Uint8Array {
  return Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (char) => char.charCodeAt(0));
}

export async function saveTextFile(options: SaveFileOptions): Promise<boolean> {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      defaultPath: options.defaultName,
      filters: dialogFilter(options.filterName, options.extension),
    });
    if (path === null) return false;
    const { mkdir, writeFile, writeTextFile } = await import("@tauri-apps/plugin-fs");
    await writeTextFile(path, options.content);
    const folder = path.replace(/[\\/][^\\/]*$/, "");
    const files = options.files ?? [];
    for (const dir of new Set(files.map((file) => file.path.replace(/\/[^/]*$/, "")))) await mkdir(`${folder}/${dir}`, { recursive: true });
    for (const file of files) await writeFile(`${folder}/${file.path}`, dataUrlBytes(file.dataUrl));
    return true;
  }
  const url = URL.createObjectURL(new Blob([options.content], { type: "text/plain" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = options.defaultName;
  anchor.click();
  URL.revokeObjectURL(url);
  return true;
}

export async function openTextFile(options: OpenFileOptions): Promise<string | null> {
  if (isTauri()) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      multiple: false,
      directory: false,
      filters: dialogFilter(options.filterName, options.extension),
    });
    if (path === null) return null;
    const { readTextFile } = await import("@tauri-apps/plugin-fs");
    return readTextFile(path);
  }
  return readBrowserFile(options.extension);
}

function readBrowserFile(extension: string): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = `.${extension}`;
    input.style.display = "none";
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        finish(null);
        return;
      }
      file.text().then(
        (text) => finish(text),
        () => finish(null),
      );
    });
    input.addEventListener("cancel", () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}

/** Absolute path of a folder chosen in the system dialog, or null when the user cancels. Desktop only. */
export async function pickFolder(defaultPath?: string): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  return open({ directory: true, multiple: false, defaultPath });
}

/** Absolute path of a file chosen in the system dialog (a program, for example), or null when the user cancels.
 * Desktop only. */
export async function pickFile(): Promise<string | null> {
  if (!isTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  return open({ directory: false, multiple: false });
}
