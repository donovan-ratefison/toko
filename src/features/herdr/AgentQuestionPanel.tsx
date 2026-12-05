// The question of a blocked agent (a permission prompt, a question of claude AskUserQuestion): its tabs, its text and
// its options, read from the screen of the pane every 2 s. A click on an option, a digit key or a custom text answers
// it without the terminal. Shown in the Threads view and in the Answer dialog of the Herdr sidebar.
import { useEffect, useRef, useState } from "react";
import { Check, MessageCircleQuestion } from "lucide-react";
import { errorText } from "@/app/context";
import { useAppStore } from "@/app/store";
import type { AgentAnswer, AgentQuestion } from "@/domain/agent-question";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Textarea } from "@/ui/textarea";

const POLL_MS = 2000;
/** The wait after an answer before the next read: the agent needs a moment to change its screen. */
const AFTER_ANSWER_MS = 500;

interface AgentQuestionPanelProps {
  hostId: string;
  paneId: string;
  agentLabel: string;
  /** After an answer, when the agent no longer waits (the read gives null). */
  onAnswered?(): void;
}

/** Nothing while the agent does not wait for an answer. */
export function AgentQuestionPanel({ hostId, paneId, agentLabel, onAnswered }: AgentQuestionPanelProps) {
  const [question, setQuestion] = useState<AgentQuestion | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = useRef<() => Promise<void>>(async () => {});
  const answered = useRef(false);
  const onAnsweredRef = useRef(onAnswered);
  useEffect(() => {
    onAnsweredRef.current = onAnswered;
  });

  useEffect(() => {
    let alive = true;
    read.current = async () => {
      let next: AgentQuestion | null;
      try {
        next = await useAppStore.getState().readAgentQuestion(hostId, paneId);
      } catch {
        // A failed read (for example a slow SSH host) keeps the last question; the next poll tries again.
        return;
      }
      if (!alive) return;
      setQuestion(next);
      if (next === null && answered.current) {
        answered.current = false;
        onAnsweredRef.current?.();
      }
    };
    void read.current();
    const timer = setInterval(() => void read.current(), POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [hostId, paneId]);

  if (question === null) return null;

  async function answer(value: AgentAnswer): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await useAppStore.getState().answerAgentQuestion(hostId, paneId, value);
      answered.current = true;
      if ("text" in value) setText("");
      setTimeout(() => void read.current(), AFTER_ANSWER_MS);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  const custom = text.trim();
  const sendText = () => {
    if (custom !== "") void answer({ text: custom });
  };

  return (
    <section
      data-testid="agent-question"
      aria-label={`Question from ${agentLabel}`}
      className="flex min-w-0 flex-col gap-3 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm"
      onKeyDown={(event) => {
        // The digit of an option picks it, except in the text field.
        if (event.target instanceof HTMLTextAreaElement || event.ctrlKey || event.metaKey || event.altKey) return;
        const option = question.options.find((item) => item.key === event.key);
        if (option === undefined) return;
        event.preventDefault();
        void answer({ key: option.key });
      }}
    >
      <p className="flex min-w-0 items-center gap-2 font-medium">
        <MessageCircleQuestion aria-hidden className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="min-w-0 truncate">{agentLabel} is waiting for an answer</span>
      </p>
      {question.tabs.length > 0 && (
        // Display only: the screen of the agent decides the active tab.
        <ol aria-label="Question parts" className="flex flex-wrap gap-1">
          {question.tabs.map((tab, index) => (
            <li
              key={index}
              data-testid="agent-question-tab"
              aria-current={tab.active ? "step" : undefined}
              className={cn(
                "inline-flex h-6 max-w-full items-center gap-1 rounded-full border px-2 text-xs",
                tab.active
                  ? "border-amber-500/60 bg-amber-500/15 font-medium text-foreground"
                  : "border-border text-muted-foreground",
              )}
            >
              {tab.done && <Check aria-label="Done" className="size-3 shrink-0" />}
              <span className="truncate">{tab.label}</span>
            </li>
          ))}
        </ol>
      )}
      {question.text !== "" && <p className="max-h-40 overflow-y-auto whitespace-pre-wrap">{question.text}</p>}
      {question.options.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {question.options.map((option) => (
            <button
              key={option.key}
              type="button"
              data-testid="agent-question-option"
              data-key={option.key}
              disabled={busy}
              onClick={() => void answer({ key: option.key })}
              className={cn(
                "flex w-full items-start gap-2 rounded-md border border-border bg-background px-2.5 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
                option.selected && "ring-2 ring-amber-500/50",
              )}
            >
              <kbd className="mt-px inline-flex size-5 shrink-0 items-center justify-center rounded border border-border bg-muted font-mono text-[11px]">
                {option.key}
              </kbd>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium [overflow-wrap:anywhere]">{option.label}</span>
                {option.description !== "" && (
                  <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{option.description}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      ) : (
        // No numbered menu on the screen: show it, so that the user sees what the agent asks.
        <pre className="max-h-48 overflow-auto rounded-md border border-border bg-muted/50 p-2 font-mono text-xs">
          {question.screen}
        </pre>
      )}
      <div className="flex items-end gap-2">
        <Textarea
          data-testid="agent-question-text"
          aria-label="Custom answer"
          placeholder="Type a custom answer"
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            sendText();
          }}
          className="min-h-14 max-h-34 flex-1 bg-background text-sm md:text-sm"
        />
        <Button type="button" data-testid="agent-question-send" disabled={busy || custom === ""} onClick={sendText}>
          Send answer
        </Button>
      </div>
      {error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
