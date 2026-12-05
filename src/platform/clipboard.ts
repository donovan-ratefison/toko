// Clipboard access: Tauri plugin on the desktop, Web API in the browser.
import { invoke, isTauri } from "@tauri-apps/api/core";

export async function writeClipboardText(text: string): Promise<void> {
  if (isTauri()) {
    const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
    await writeText(text);
    return;
  }
  await navigator.clipboard.writeText(text);
}

export async function readClipboardText(): Promise<string> {
  if (isTauri()) {
    const { readText } = await import("@tauri-apps/plugin-clipboard-manager");
    return readText();
  }
  return navigator.clipboard.readText();
}

/**
 * Markdown as plain text plus the same content as HTML: a paste in a card, a document or a mail
 * keeps bold, lists and headings, a paste in a terminal gets the Markdown.
 */
export async function writeClipboardMarkdown(markdown: string): Promise<void> {
  // Loaded on use: the conversion needs a DOM, which the platform layer always has.
  const { markdownToHtml } = await import("@/features/editor/markdown");
  const html = markdownToHtml(markdown);
  if (isTauri()) {
    const { writeHtml } = await import("@tauri-apps/plugin-clipboard-manager");
    await writeHtml(html, markdown);
    return;
  }
  await navigator.clipboard.write([
    new ClipboardItem({
      "text/plain": new Blob([markdown], { type: "text/plain" }),
      "text/html": new Blob([html], { type: "text/html" }),
    }),
  ]);
}

/** The image as PNG, the format that every desktop app and browser accepts. */
export async function writeClipboardImage(dataUrl: string): Promise<void> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("The image cannot be read");
  context.drawImage(image, 0, 0);
  if (isTauri()) {
    const [{ Image: TauriImage }, { writeImage }] = await Promise.all([
      import("@tauri-apps/api/image"),
      import("@tauri-apps/plugin-clipboard-manager"),
    ]);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    await writeImage(await TauriImage.new(new Uint8Array(data.buffer), canvas.width, canvas.height));
    return;
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (blob === null) throw new Error("The image cannot be read");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

/**
 * The image on the clipboard as a PNG data URL, or null.
 * Desktop only: the Linux webview does not give pasted images in the paste event. The browser does, so it returns null.
 * The PNG is made in Rust (clipboard.rs): the plugin readImage gives the raw pixels, which is slow for a big image.
 */
export async function readClipboardImage(): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string | null>("clipboard_image_png");
}
