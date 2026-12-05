// @vitest-environment jsdom
// Component tests of the dependency arrows (change shift-planner, task 1.2): one curve per edge, staggered
// anchors when several arrows leave the same block, double-click kind toggle, hover focus, draft line.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DependencyLayer, type ShiftBox } from "./DependencyLayer";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const box = (id: string, x: number, y: number): ShiftBox => ({ id, x, y, w: 100, h: 36 });

const boxes = [box("up", 10, 0), box("down", 300, 0), box("down2", 300, 60)];
const edges = [
  { id: "e1", sendId: "down", dependsOnSendId: "up", kind: "hard" as const },
  { id: "e2", sendId: "down2", dependsOnSendId: "up", kind: "soft" as const },
];

let root: Root | null = null;
const onToggleKind = vi.fn<(edgeId: string) => void>();

async function render(props: Partial<Parameters<typeof DependencyLayer>[0]> = {}): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <DependencyLayer
        boxes={boxes}
        edges={edges}
        conflicts={new Set()}
        hoveredBlockId={null}
        draft={null}
        onToggleKind={onToggleKind}
        {...props}
      />,
    ),
  );
  return;
}

beforeEach(() => {
  onToggleKind.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("DependencyLayer", () => {
  it("draws one curve per edge with staggered anchors on the shared upstream", async () => {
    await render();
    const paths = [...document.querySelectorAll<SVGPathElement>('path[fill="none"][strokeWidth="1.25"], path[stroke-width="1.25"]')];
    expect(paths).toHaveLength(2);
    // The anchors of the two arrows leaving "up" sit at different heights (one slot per index).
    const starts = paths.map((path) => path.getAttribute("d")!.split(" ")[2]);
    expect(starts[0]).not.toBe(starts[1]);
  });

  it("toggles the kind on a double-click on an edge", async () => {
    await render();
    const hit = document.querySelector('[data-testid="shift-edge-hit-e1"]')!;
    act(() => hit.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(onToggleKind).toHaveBeenCalledWith("e1");
  });

  it("draws the draft line while an edge is being pulled", async () => {
    await render({ draft: { fromId: "up", x: 500, y: 200 } });
    const draft = [...document.querySelectorAll("path")].find((path) => path.getAttribute("stroke-dasharray") === "4 4");
    expect(draft).not.toBeUndefined();
    expect(draft?.getAttribute("d")).toContain("500 200");
  });
});
