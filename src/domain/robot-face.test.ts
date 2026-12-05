// parseFace: the three face forms and the fallbacks to the default face.
import { describe, expect, it } from "vitest";
import { DEFAULT_ROBOT_FACE } from "@/features/dock/builtins";
import { parseFace } from "./robot-face";

const known = (name: string) => name === "book-open";
const png = "data:image/png;base64,iVBORw0KGgo=";

describe("parseFace", () => {
  it("reads an emoji (first grapheme only), a known icon and a PNG data URL", () => {
    const cases: [string, unknown][] = [
      ["🛠️🧪", { kind: "emoji", text: "🛠️" }],
      ["👩🏽‍💻 dev", { kind: "emoji", text: "👩🏽‍💻" }],
      ["Ab", { kind: "emoji", text: "A" }],
      ["lucide:book-open", { kind: "icon", name: "book-open" }],
      [`image:${png}`, { kind: "image", src: png }],
    ];
    expect(cases.map(([value]) => [value, parseFace(value, known)])).toEqual(cases);
  });

  it("falls back to the default face for a blank value, an unknown icon and any other image source", () => {
    const values = ["", "   ", "lucide:no-such-icon", "lucide:", "image:data:image/svg+xml;base64,PHN2Zz4=", "image:https://example.com/a.png", "image:"];
    for (const value of values) expect(parseFace(value, known), value).toEqual({ kind: "emoji", text: DEFAULT_ROBOT_FACE });
  });
});
