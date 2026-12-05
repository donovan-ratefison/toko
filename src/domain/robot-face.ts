// Robot faces (change library-robots, design 7): an emoji, a Lucide icon ("lucide:<name>"),
// or an uploaded image ("image:data:image/png;base64,..."). Pure parsing, no React.

export type FaceKind =
  | { kind: "emoji"; text: string }
  | { kind: "icon"; name: string }
  | { kind: "image"; src: string };

export const ICON_FACE_PREFIX = "lucide:";
export const IMAGE_FACE_PREFIX = "image:";
const PNG_DATA_URL_PREFIX = "data:image/png;base64,";
/** Same value as DEFAULT_ROBOT_FACE of the dock builtins (the domain does not import features). */
const DEFAULT_FACE: FaceKind = { kind: "emoji", text: "🤖" };

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** First grapheme of a text ("" for an empty text). Keeps emoji with modifiers whole. */
export function firstGrapheme(text: string): string {
  for (const { segment } of segmenter.segment(text.trim())) return segment;
  return "";
}

/** knownIcon tells whether a Lucide name exists (iconNames of lucide-react/dynamic in the app). */
export function parseFace(face: string, knownIcon: (name: string) => boolean): FaceKind {
  if (face.startsWith(ICON_FACE_PREFIX)) {
    const name = face.slice(ICON_FACE_PREFIX.length);
    return knownIcon(name) ? { kind: "icon", name } : DEFAULT_FACE;
  }
  if (face.startsWith(IMAGE_FACE_PREFIX)) {
    const src = face.slice(IMAGE_FACE_PREFIX.length);
    return src.startsWith(PNG_DATA_URL_PREFIX) ? { kind: "image", src } : DEFAULT_FACE;
  }
  const text = firstGrapheme(face);
  return text === "" ? DEFAULT_FACE : { kind: "emoji", text };
}
