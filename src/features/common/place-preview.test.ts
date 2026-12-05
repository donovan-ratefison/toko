import { describe, expect, it } from "vitest";
import { placePreview } from "./place-preview";

const size = { width: 320, height: 200 };
const viewport = { width: 1280, height: 800 };

describe("placePreview", () => {
  it("places the preview under the link, left aligned", () => {
    expect(placePreview({ left: 100, top: 100, bottom: 120 }, size, viewport)).toEqual({ left: 100, top: 128, above: false });
  });

  it("flips above the link when the room below is too small", () => {
    expect(placePreview({ left: 100, top: 700, bottom: 720 }, size, viewport)).toEqual({ left: 100, top: 492, above: true });
  });

  it("clamps the preview inside the right and the left edge", () => {
    expect(placePreview({ left: 1200, top: 100, bottom: 120 }, size, viewport).left).toBe(952);
    expect(placePreview({ left: -40, top: 100, bottom: 120 }, size, viewport).left).toBe(8);
  });

  it("stays inside the viewport when there is no room above or below", () => {
    expect(placePreview({ left: 0, top: 150, bottom: 170 }, size, { width: 375, height: 300 })).toEqual({ left: 8, top: 92, above: false });
  });
});
