// Insert board images (change board-images): a multiple file picker that also takes SVG,
// and the natural size of each image scaled into the default board image box.
import { BOARD_IMAGE_HEIGHT, BOARD_IMAGE_WIDTH } from "@/domain/layout";

export function pickImageFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;
    input.style.display = "none";
    let settled = false;
    const finish = (files: File[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish([...(input.files ?? [])]));
    input.addEventListener("cancel", () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

/** Natural size of a data URL image, scaled down into the default board image box.
 * A size that cannot be read (an SVG without intrinsic size) falls back to the default. */
export function fittedImageSize(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(fit(image.naturalWidth, image.naturalHeight));
    image.onerror = () => resolve({ w: BOARD_IMAGE_WIDTH, h: BOARD_IMAGE_HEIGHT });
    image.src = dataUrl;
  });
}

function fit(w: number, h: number): { w: number; h: number } {
  if (w <= 0 || h <= 0) return { w: BOARD_IMAGE_WIDTH, h: BOARD_IMAGE_HEIGHT };
  const scale = Math.min(1, BOARD_IMAGE_WIDTH / w, BOARD_IMAGE_HEIGHT / h);
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}
