// Pasted images in a reply box: a text paste stays text, image files go through, and a paste without files reads the
// image of the clipboard from the platform (the Linux webview hides it).
import { describe, expect, it, vi } from "vitest";
import { pasteKeyFallback, pastedImages } from "./image-paste";

const readClipboardImage = vi.fn<() => Promise<string | null>>();
vi.mock("@/platform", () => ({ platform: { readClipboardImage: () => readClipboardImage() } }));

function transfer(text: string, files: File[]): DataTransfer {
  return {
    getData: (type: string) => (type === "text/plain" ? text : ""),
    items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })),
    files,
  } as unknown as DataTransfer;
}

describe("pastedImages", () => {
  it("a text paste gives null", () => {
    expect(pastedImages(transfer("hello", []))).toBeNull();
  });

  it("image files of the event go through", async () => {
    const file = new File(["x"], "a.png", { type: "image/png" });
    expect(await pastedImages(transfer("", [file]))).toEqual([file]);
  });

  it("no file in the event: the image of the clipboard, or nothing", async () => {
    readClipboardImage.mockResolvedValueOnce("data:image/png;base64,iVBORw0KGgo=");
    const [file] = (await pastedImages(transfer("", []))) ?? [];
    expect(file).toMatchObject({ name: "pasted.png", type: "image/png" });
    readClipboardImage.mockResolvedValueOnce(null);
    expect(await pastedImages(transfer("", []))).toEqual([]);
  });

  it("Ctrl+V without a paste event in 150 ms reads the clipboard image; a paste event in that time wins", async () => {
    vi.useFakeTimers();
    const onImages = vi.fn();
    readClipboardImage.mockResolvedValue("data:image/png;base64,iVBORw0KGgo=");
    pasteKeyFallback(() => 0, onImages);
    await vi.advanceTimersByTimeAsync(150);
    expect(await onImages.mock.calls[0][0]).toEqual([expect.objectContaining({ name: "pasted.png" })]);

    onImages.mockClear();
    pasteKeyFallback(() => Date.now(), onImages);
    await vi.advanceTimersByTimeAsync(150);
    expect(onImages).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
