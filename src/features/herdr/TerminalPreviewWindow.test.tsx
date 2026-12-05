// @vitest-environment jsdom
// Position of a terminal preview: kept in the viewport, so its header stays visible in a low window.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { useAppStore } from "@/app/store";
import { DEFAULT_HERDR_SETTINGS } from "@/domain/herdr";
import { saveFloatingSize } from "@/platform/storage";
import { TerminalPreviewWindow } from "./TerminalPreviewWindow";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const height = window.innerHeight;
afterEach(() => {
  window.innerHeight = height;
  document.body.innerHTML = "";
  localStorage.clear();
});

function renderPreview(): HTMLElement | null {
  useAppStore.setState((state) => ({
    settings: { ...state.settings, herdr: { ...DEFAULT_HERDR_SETTINGS } },
    herdrHosts: {},
    repos: null,
    cardSends: {},
  }));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const preview = { id: "p1", hostId: "local", paneId: "w1:p1", sourceCardId: null, replySendId: "s1", tab: "output" as const };
  act(() => root.render(<TerminalPreviewWindow preview={preview} slot={0} zIndex={40} onRaise={() => {}} />));
  const frame = host.querySelector<HTMLElement>('[data-testid="terminal-preview"]');
  act(() => root.unmount());
  return frame;
}

it("keeps the first position in a low window", () => {
  window.innerHeight = 300;
  const frame = renderPreview();
  expect(frame?.style.top).toBe("16px");
  expect(frame?.style.left).toBe("16px");
});

it("opens with the remembered preview size and places the window with it", () => {
  saveFloatingSize("preview", { width: 500, height: 300 });
  const frame = renderPreview();
  expect(frame?.style.width).toBe("500px");
  expect(frame?.style.height).toBe("300px");
  // Bottom left of the viewport (no canvas): 768 - 300 - 16.
  expect(frame?.style.top).toBe("452px");
});
