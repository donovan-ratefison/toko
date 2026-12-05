// @vitest-environment jsdom
// Templates row of the send confirmation (change herdr-round-3, R10; change herdr-round-4, H33): Header and Footer
// side by side, two-line selects with search, None first, the preview shows the composed text, the remembered
// choice of the agent, a missing template is None.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import { withReplyFooter } from "@/herdr/reply-file";
import { TooltipProvider } from "@/ui/tooltip";
import { DEFAULT_HERDR_SETTINGS, type HerdrHostState, type HerdrSendRequest, type PromptTemplate } from "@/domain/herdr";
import { HerdrSendDialogs } from "./HerdrSendDialogs";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as Record<string, unknown>).ResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver ?? ResizeObserverStub;
Element.prototype.scrollIntoView = () => {};

const HOST: HerdrHostState = {
  kind: "live",
  updatedAt: "2026-10-19T10:00:00.000Z",
  snapshot: {
    version: "0.8.2",
    workspaces: [{ id: "w1", label: "toko", number: 1 }],
    tabs: [{ id: "t1", workspaceId: "w1", label: "agents", number: 1 }],
    panes: [
      { id: "p1", workspaceId: "w1", tabId: "t1", agent: "pi", label: "impl-ui", status: "idle", cwd: "/home/me/dev/toko", title: "", stateChangeSeq: 1, session: null },
      { id: "p2", workspaceId: "w1", tabId: "t1", agent: "pi", label: "docs", status: "idle", cwd: "/home/me/docs", title: "", stateChangeSeq: 1, session: null },
    ],
  },
};

const TEMPLATES: PromptTemplate[] = [
  { id: "h2", kind: "header", name: "Bug hunt", text: "Find the root cause." },
  { id: "h1", kind: "header", name: "Plan only", text: "Plan for {{agent}} in {{folder}}." },
  { id: "f1", kind: "footer", name: "Report", text: "End with a report." },
];

const REQUEST: HerdrSendRequest = {
  kind: "confirm",
  cardId: "c1",
  hostId: "local",
  paneId: "p1",
  text: "Fix the total",
  body: "Fix the total",
  templates: TEMPLATES,
  choice: { header: null, footer: null },
};

let root: Root | null = null;

beforeEach(() => {
  useAppStore.setState({
    settings: { ...useAppStore.getState().settings, herdr: DEFAULT_HERDR_SETTINGS },
    cards: {},
    herdrHosts: { local: HOST },
    herdrSendRequest: null,
    confirmHerdrSend: vi.fn(async () => {}),
  });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() =>
    root?.render(
      <TooltipProvider>
        <HerdrSendDialogs />
      </TooltipProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

async function open(request: HerdrSendRequest): Promise<void> {
  await act(async () => useAppStore.setState({ herdrSendRequest: request }));
}

const find = (testId: string) => document.body.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const items = (testId: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${testId}-item"]`)];
/** The first line (the template name) of each row. */
const names = (testId: string) => items(testId).map((item) => item.querySelector("span > span")?.textContent ?? item.textContent);
/** The first line of the trigger. */
const shownName = (testId: string) => find(testId)?.querySelector("span > span")?.textContent ?? find(testId)?.textContent;

function type(testId: string, value: string): void {
  const input = find(testId) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("send confirmation templates (R10)", () => {
  it("lists None first then the templates of the kind, searches, and the preview shows the composed text", async () => {
    await open(REQUEST);
    expect(shownName("herdr-send-header")).toBe("Header");
    expect(shownName("herdr-send-footer")).toBe("Footer");
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter("Fix the total"));

    act(() => find("herdr-send-header")?.click());
    expect(names("herdr-send-header")).toEqual(["None", "Bug hunt", "Plan only"]);
    type("herdr-send-header-search", "plan");
    expect(names("herdr-send-header")).toEqual(["Plan only"]);
    act(() => find("herdr-send-header-search")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
    expect(shownName("herdr-send-header")).toBe("Plan only");
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter("Plan for impl-ui in /home/me/dev/toko.\n\nFix the total"));

    act(() => find("herdr-send-footer")?.click());
    expect(names("herdr-send-footer")).toEqual(["None", "Report"]);
    act(() => items("herdr-send-footer")[1]?.click());
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter("Plan for impl-ui in /home/me/dev/toko.\n\nFix the total\n\nEnd with a report."));

    // None takes the header out again.
    act(() => find("herdr-send-header")?.click());
    act(() => items("herdr-send-header")[0]?.click());
    expect(shownName("herdr-send-header")).toBe("Header");
    expect(find("herdr-send-text")?.textContent).toBe(withReplyFooter("Fix the total\n\nEnd with a report."));
  });

  it("a template pick keeps the other choices of the dialog (Reply card)", async () => {
    await open(REQUEST);
    act(() => find("herdr-send-reply-card")?.click());
    expect(find("herdr-send-reply-card")?.getAttribute("aria-checked")).toBe("false");
    act(() => find("herdr-send-header")?.click());
    act(() => items("herdr-send-header")[1]?.click());
    expect(find("herdr-send-reply-card")?.getAttribute("aria-checked")).toBe("false");
  });

  it("opens with the choice of the request (the remembered choice of the agent); a missing template shows None", async () => {
    await open({ ...REQUEST, choice: { header: "h1", footer: "f1" }, text: "Plan for impl-ui in /home/me/dev/toko.\n\nFix the total\n\nEnd with a report." });
    expect(shownName("herdr-send-header")).toBe("Plan only");
    expect(shownName("herdr-send-footer")).toBe("Report");
    await act(async () => useAppStore.setState({ herdrSendRequest: null }));
    await open({ ...REQUEST, paneId: "p2", templates: [...TEMPLATES], choice: { header: "gone", footer: null } });
    expect(shownName("herdr-send-header")).toBe("Header");
  });
});
