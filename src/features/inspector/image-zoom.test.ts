import { describe, expect, it } from "vitest";
import { FIT, MAX_SCALE, zoomAt } from "./image-zoom";

describe("zoomAt", () => {
  it("keeps the point under the pointer in place and clamps the scale", () => {
    const view = zoomAt(FIT, { x: 100, y: -50 }, 2);
    expect(view).toEqual({ scale: 2, x: -100, y: 50 });
    // The image point under the pointer: (pointer - offset) / scale stays the same.
    expect((100 - view.x) / view.scale).toBe(100);
    expect(zoomAt(view, { x: 0, y: 0 }, 100).scale).toBe(MAX_SCALE);
    expect(zoomAt(view, { x: 30, y: 30 }, 0.1)).toEqual(FIT);
  });
});
