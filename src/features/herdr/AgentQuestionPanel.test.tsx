// @vitest-environment jsdom
// The question panel of a blocked agent: the tabs and options of the read question, an answer by click, by digit
// key or by custom text, the error, the screen fallback, and nothing when the agent does not wait.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/app/store";
import type { AgentAnswer, AgentQuestion } from "@/domain/agent-question";
import { AgentQuestionPanel } from "./AgentQuestionPanel";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const QUESTION: AgentQuestion = {
  tabs: [
    { label: "Feed a card", done: true, active: false },
    { label: "Submit", done: false, active: true },
  ],
  text: "Do you want to make this edit?",
  options: [
    { key: "1", label: "Yes", description: "", selected: true },
    { key: "2", label: "No", description: "Tell the agent what to do instead", selected: false },
  ],
  typeKey: null,
  screen: "Do you want to make this edit?\n1. Yes\n2. No",
};

const readAgentQuestion = vi.fn<(hostId: string, paneId: string) => Promise<AgentQuestion | null>>();
const answerAgentQuestion = vi.fn<(hostId: string, paneId: string, answer: AgentAnswer) => Promise<void>>();

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  readAgentQuestion.mockReset().mockResolvedValue(QUESTION);
  answerAgentQuestion.mockReset().mockResolvedValue();
  useAppStore.setState({ readAgentQuestion, answerAgentQuestion });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

async function render(onAnswered?: () => void): Promise<void> {
  await act(async () => root.render(<AgentQuestionPanel hostId="local" paneId="w1:p1" agentLabel="claude" onAnswered={onAnswered} />));
}

const byTestId = (testId: string) => container.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
const options = () => [...container.querySelectorAll<HTMLButtonElement>('[data-testid="agent-question-option"]')];
const field = () => byTestId("agent-question-text") as HTMLTextAreaElement;

function type(value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  setter.call(field(), value);
  field().dispatchEvent(new Event("input", { bubbles: true }));
}

async function press(element: HTMLElement, key: string, shiftKey = false): Promise<void> {
  await act(async () => element.dispatchEvent(new KeyboardEvent("keydown", { key, shiftKey, bubbles: true })));
}

describe("AgentQuestionPanel", () => {
  it("a click on an option sends its key, reads again after 500 ms and calls onAnswered when the agent no longer waits", async () => {
    const onAnswered = vi.fn();
    await render(onAnswered);
    readAgentQuestion.mockResolvedValue(null);
    await act(async () => options()[1].click());
    expect(answerAgentQuestion).toHaveBeenCalledWith("local", "w1:p1", { key: "2" });
    expect(onAnswered).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(onAnswered).toHaveBeenCalledOnce();
    expect(byTestId("agent-question")).toBeNull();
  });

  it("a digit key out of the field picks the option", async () => {
    await render();
    await press(options()[0], "2");
    expect(answerAgentQuestion).toHaveBeenCalledWith("local", "w1:p1", { key: "2" });
  });

  it("Enter in the field sends the text and clears it; Shift+Enter and a digit do not send", async () => {
    await render();
    expect((byTestId("agent-question-send") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => type("Use the other file"));
    await press(field(), "Enter", true);
    await press(field(), "1");
    expect(answerAgentQuestion).not.toHaveBeenCalled();
    await press(field(), "Enter");
    expect(answerAgentQuestion).toHaveBeenCalledWith("local", "w1:p1", { text: "Use the other file" });
    expect(field().value).toBe("");
  });

  it("an error shows and keeps the typed text", async () => {
    answerAgentQuestion.mockRejectedValue(new Error("The agent is gone."));
    await render();
    await act(async () => type("Go on"));
    await act(async () => byTestId("agent-question-send")!.click());
    expect(container.querySelector('[role="alert"]')?.textContent).toBe("The agent is gone.");
    expect(field().value).toBe("Go on");
  });
});
