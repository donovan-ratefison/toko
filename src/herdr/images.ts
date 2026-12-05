// Card images sent to the Herdr agents (change herdr-round-3, R9). At the send, Toko writes each image to
// ~/.cache/toko/herdr/<send id>/image-<n>.<ext> on the host of the agent and puts the paths in the text: Claude Code
// reads an image from a file path in the prompt.
import type { CardImage } from "@/domain/types";

const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/** A file to write for a send: its name in the send folder and its bytes in base64. */
export interface ImageFile {
  name: string;
  base64: string;
}

/** The images that an agent can read (PNG, JPEG, WebP, GIF), in order, named image-1.png, image-2.jpg, ... Other
 * types are skipped. */
export function sendableImages(images: CardImage[]): ImageFile[] {
  const files: ImageFile[] = [];
  for (const image of images) {
    const match = /^data:([^;,]+);base64,([\s\S]*)$/i.exec(image.dataUrl);
    const extension = match === null ? undefined : EXTENSIONS[match[1].toLowerCase()];
    if (match === null || extension === undefined) continue;
    files.push({ name: `image-${files.length + 1}.${extension}`, base64: match[2] });
  }
  return files;
}

/** The name for HerdrTransport.writeFile: relative to the home folder of the host. */
export function imageFileName(sendId: string, file: ImageFile): string {
  return `.cache/toko/herdr/${sendId}/${file.name}`;
}

/** The send id is not known before the send: the confirmation shows this folder. */
const PLACEHOLDER_FOLDER = "~/.cache/toko/herdr/<send>/";

/** The paths that the confirmation shows, one per image that an agent can read. */
export function placeholderPaths(images: CardImage[]): string[] {
  return sendableImages(images).map((file) => `${PLACEHOLDER_FOLDER}${file.name}`);
}

/** "Images:", then one path per line. */
export function imageLines(paths: string[]): string {
  return ["Images:", ...paths].join("\n");
}

/** The placeholder image lines in a composed text, with the blank line before them. */
const PLACEHOLDER_LINES = /\n\nImages:(?:\n~\/\.cache\/toko\/herdr\/<send>\/image-\d+\.[a-z]+)+/;

/** True when the text has the placeholder image lines: the send attaches the images. */
export function hasImageLines(text: string): boolean {
  return PLACEHOLDER_LINES.test(text);
}

/** The text with the real paths in place of the placeholder image lines. No path: the lines go. */
export function withImagePaths(text: string, paths: string[]): string {
  return text.replace(PLACEHOLDER_LINES, () => (paths.length === 0 ? "" : `\n\n${imageLines(paths)}`));
}
