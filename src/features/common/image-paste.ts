import { platform } from "@/platform";

// Pasted images: a paste with image files and no text is an image paste; any other paste stays text.
export function pastedImageFiles(data: DataTransfer | null): File[] {
  if (data === null || hasText(data)) return [];
  const fromItems = [...data.items]
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file) => file !== null);
  return fromItems.length > 0 ? fromItems : [...data.files].filter((file) => file.type.startsWith("image/"));
}

/** The images of a paste without text, else null (a text paste: the box keeps it). The caller stops the default
 * paste when the result is not null. No image file in the event: the Linux webview hides the image, the platform
 * reads it from the clipboard. */
export function pastedImages(data: DataTransfer | null): Promise<File[]> | null {
  if (hasText(data)) return null;
  const files = pastedImageFiles(data);
  return files.length > 0 ? Promise.resolve(files) : clipboardImageFiles();
}

/** The image of the clipboard as a PNG file, read by the platform. Empty: no image, or a browser. No fetch of the
 * data URL: the CSP of the app blocks it. */
export async function clipboardImageFiles(): Promise<File[]> {
  const dataUrl = await platform.readClipboardImage();
  if (dataUrl === null) return [];
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(",") + 1)), (char) => char.charCodeAt(0));
  return [new File([bytes], "pasted.png", { type: "image/png" })];
}

/** A text box: it takes the paste itself. */
export function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea") !== null);
}

/** Ctrl+V or Cmd+V. */
export function isPasteKey(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "v";
}

/** After Ctrl+V in a text box. The Linux webview fires no paste event when the clipboard has only an image: when no
 * paste event comes in 150 ms, the platform reads the clipboard image. pastedAt: the time of the last paste event of
 * the box. onImages gets the read at its start, so the box can show that the paste works. */
export function pasteKeyFallback(pastedAt: () => number, onImages: (images: Promise<File[]>) => void): void {
  const pressedAt = Date.now();
  // ponytail: the same 150 ms wait as the board (use-canvas-events.ts); a paste event in that time wins.
  setTimeout(() => {
    if (pastedAt() < pressedAt) onImages(clipboardImageFiles());
  }, 150);
}

/** Some apps put a picture of the copied text next to the text: the text wins. */
export function hasText(data: DataTransfer | null): boolean {
  return data !== null && data.getData("text/plain") !== "";
}

export function readDataUrls(files: File[]): Promise<string[]> {
  return Promise.all(
    files.map(
      (file) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error ?? new Error("The image cannot be read"));
          reader.readAsDataURL(file);
        }),
    ),
  );
}
