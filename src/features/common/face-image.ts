// Uploaded robot face (change library-robots, design 7): the centered square of the image,
// drawn at 96 x 96 px and stored as a PNG data URL. SVG files take the same path.
import { IMAGE_FACE_PREFIX } from "@/domain/robot-face";

export const FACE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const FACE_IMAGE_SIDE = 96;

/** Face string ("image:data:image/png;base64,...") of an image file. Rejects with a user message. */
export async function faceFromImageFile(file: File): Promise<string> {
  if (file.size > FACE_IMAGE_MAX_BYTES) throw new Error("The image is larger than 5 MB");
  const image = await loadImage(await readDataUrl(file));
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = FACE_IMAGE_SIDE;
  canvas.height = FACE_IMAGE_SIDE;
  const context = canvas.getContext("2d");
  if (context === null) throw unreadable();
  if (side <= 0) {
    // An SVG with a viewBox only has no natural size: draw the whole image.
    context.drawImage(image, 0, 0, FACE_IMAGE_SIDE, FACE_IMAGE_SIDE);
  } else {
    const sx = (image.naturalWidth - side) / 2;
    const sy = (image.naturalHeight - side) / 2;
    context.drawImage(image, sx, sy, side, side, 0, 0, FACE_IMAGE_SIDE, FACE_IMAGE_SIDE);
  }
  try {
    return IMAGE_FACE_PREFIX + canvas.toDataURL("image/png");
  } catch {
    // A tainted canvas (some SVG files) cannot export its pixels.
    throw unreadable();
  }
}

function unreadable(): Error {
  return new Error("The image cannot be read");
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(unreadable());
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(unreadable());
    image.src = src;
  });
}
