// Merge dialog (design 10.3, feedback-1 5.7): concatenate or AI merge.
// The body mounts on each open, so the dialog state starts fresh. The AI merge
// launches a background run: the dialog closes at once and the card fills later.
import { useMemo, useState } from "react";
import { useAppStore } from "@/app/store";
import type { SourceMode } from "@/app/state";
import { composeMerge } from "@/ai/compose";
import { mergeMarkdown, type MergeSeparator } from "@/domain/merge";
import { plural } from "@/domain/text";
import type { Card } from "@/domain/types";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { cn } from "@/lib/utils";
import { markdownToDoc } from "@/features/editor/markdown";
import { MergeSourceList } from "./MergeSourceList";
import { useMergeSources } from "./use-merge-sources";

const SEPARATOR_LABELS: Record<MergeSeparator, string> = {
  blank: "Blank line",
  rule: "Horizontal rule",
  heading: "Heading per card",
};

type MergeModeKind = "concat" | "ai";

function previewOf(cards: Card[], separator: MergeSeparator): string {
  return mergeMarkdown(
    cards.map((card) => ({ title: card.title, bodyMd: card.bodyMd })),
    separator,
  );
}

export function MergeDialog() {
  const mergeCardIds = useAppStore((s) => s.mergeCardIds);
  const closeMerge = useAppStore((s) => s.closeMerge);

  return (
    <Dialog
      open={mergeCardIds !== null}
      onOpenChange={(value) => {
        if (!value) closeMerge();
      }}
    >
      <DialogContent data-testid="merge-dialog" className="sm:max-w-[560px]" aria-describedby={undefined}>
        {mergeCardIds !== null && <MergeDialogBody ids={mergeCardIds} onClose={closeMerge} />}
      </DialogContent>
    </Dialog>
  );
}

function moveItem(order: string[], fromIndex: number, toIndex: number): string[] {
  const next = [...order];
  const [moved] = next.splice(fromIndex, 1);
  if (moved === undefined) return order;
  next.splice(toIndex, 0, moved);
  return next;
}

function MergeDialogBody({ ids, onClose }: { ids: string[]; onClose(): void }) {
  const mergeCards = useAppStore((s) => s.mergeCards);
  const launchMergeRun = useAppStore((s) => s.launchMergeRun);
  const settings = useAppStore((s) => s.settings);
  const board = useAppStore((s) => s.board);
  const [mode, setMode] = useState<MergeModeKind>("concat");
  const [order, setOrder] = useState<string[]>(ids);
  const [separator, setSeparator] = useState<MergeSeparator>("blank");
  const [sourceMode, setSourceMode] = useState<SourceMode>("keep");
  const cardsById = useMergeSources(ids);

  const orderedCards = order.map((id) => cardsById[id]).filter((card) => card !== undefined);
  // Submit stays off until every source of the order is loaded: a click before that merges empty bodies.
  const allLoaded = order.every((id) => cardsById[id] !== undefined);
  const preview = useMemo(() => previewOf(orderedCards, separator), [orderedCards, separator]);
  const aiRun = useMemo(
    () =>
      mode === "ai"
        ? composeMerge({
            inputs: orderedCards,
            settings,
            systemPrompts: { global: settings.systemPrompt, board: board?.systemPrompt ?? null },
          })
        : null,
    [mode, orderedCards, settings, board],
  );

  function reorder(fromIndex: number, toIndex: number): void {
    setOrder((previous) => moveItem(previous, fromIndex, toIndex));
  }

  function remove(cardId: string): void {
    setOrder((previous) => previous.filter((id) => id !== cardId));
  }

  function submit(): void {
    // The AI merge closes the dialog at once: the run continues in the background.
    if (mode === "ai") {
      if (aiRun === null) return;
      onClose();
      void launchMergeRun({ cardIds: order, sourceMode });
      return;
    }
    void mergeCards({
      cardIds: order,
      bodyMd: preview,
      bodyDoc: markdownToDoc(preview),
      sourceMode,
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Merge {plural(order.length, "card")}</DialogTitle>
        <DialogDescription className="sr-only">
          Concatenate or AI-merge the source cards into one new card.
        </DialogDescription>
      </DialogHeader>
      <MergeOptions
        mode={mode}
        onMode={setMode}
        cards={orderedCards}
        onReorder={reorder}
        onRemove={remove}
        separator={separator}
        onSeparator={setSeparator}
        preview={preview}
        aiTokens={aiRun === null ? 0 : aiRun.estimate.inputTokens + aiRun.estimate.outputTokens}
        sourceMode={sourceMode}
        onSourceMode={setSourceMode}
      />
      <MergeFooter disabled={order.length < 2 || !allLoaded} onClose={onClose} onSubmit={submit} />
    </>
  );
}

function MergeOptions(props: {
  mode: MergeModeKind;
  onMode(mode: MergeModeKind): void;
  cards: Card[];
  onReorder(from: number, to: number): void;
  onRemove(cardId: string): void;
  separator: MergeSeparator;
  onSeparator(separator: MergeSeparator): void;
  preview: string;
  aiTokens: number;
  sourceMode: SourceMode;
  onSourceMode(mode: SourceMode): void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <MergeMode mode={props.mode} onMode={props.onMode} />
      <MergeSourceList cards={props.cards} onReorder={props.onReorder} onRemove={props.onRemove} />
      {props.mode === "concat" ? (
        <>
          <SeparatorSelect value={props.separator} onChange={props.onSeparator} />
          <div
            className="h-40 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap"
            data-testid="merge-preview"
          >
            {props.preview}
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground" data-testid="merge-ai-estimate">
          The model writes one document from the cards, with your default model. About {props.aiTokens} tokens. The
          result card is created at once and filled when the answer arrives.
        </p>
      )}
      <SourceModeControl value={props.sourceMode} onChange={props.onSourceMode} />
      {props.sourceMode === "delete" && (
        <p className="text-xs text-muted-foreground">
          The source cards are deleted. Undo is available after the merge.
        </p>
      )}
      <p className="text-xs text-muted-foreground">The new card links to its source cards.</p>
    </div>
  );
}

function MergeFooter({ disabled, onClose, onSubmit }: { disabled: boolean; onClose(): void; onSubmit(): void }) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="outline" onClick={onClose}>
        Cancel
      </Button>
      <Button data-testid="merge-submit" disabled={disabled} onClick={onSubmit}>
        Create merged card
      </Button>
    </div>
  );
}

// Concatenate joins the bodies here; AI merge lets the model write one document.
function MergeMode({ mode, onMode }: { mode: MergeModeKind; onMode(mode: MergeModeKind): void }) {
  const modes: { kind: MergeModeKind; label: string; testId: string }[] = [
    { kind: "concat", label: "Concatenate", testId: "merge-mode-concat" },
    { kind: "ai", label: "AI merge", testId: "merge-mode-ai" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="Merge mode"
      data-testid="merge-mode"
      className="inline-flex rounded-md border border-border p-0.5"
    >
      {modes.map((item) => (
        <button
          key={item.kind}
          type="button"
          role="radio"
          aria-checked={mode === item.kind}
          data-testid={item.testId}
          onClick={() => onMode(item.kind)}
          className={cn(
            "rounded-[5px] px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
            mode === item.kind
              ? "bg-accent font-medium"
              : "text-muted-foreground hover:bg-accent",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function SeparatorSelect({ value, onChange }: { value: MergeSeparator; onChange(value: MergeSeparator): void }) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as MergeSeparator)}>
      <SelectTrigger data-testid="merge-separator" aria-label="Separator">
        <span className="text-muted-foreground">Separator:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(SEPARATOR_LABELS) as MergeSeparator[]).map((separator) => (
          <SelectItem key={separator} value={separator}>
            {SEPARATOR_LABELS[separator]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const SOURCE_MODES: { mode: SourceMode; label: string; testId: string }[] = [
  { mode: "keep", label: "Keep", testId: "merge-source-keep" },
  { mode: "archive", label: "Archive", testId: "merge-source-archive" },
  { mode: "delete", label: "Delete", testId: "merge-source-delete" },
];

function SourceModeControl({ value, onChange }: { value: SourceMode; onChange(mode: SourceMode): void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">Source cards</span>
      <div
        role="radiogroup"
        aria-label="Source cards"
        data-testid="merge-source-mode"
        className="inline-flex rounded-md border border-border p-0.5"
      >
        {SOURCE_MODES.map((option) => (
          <button
            key={option.mode}
            type="button"
            role="radio"
            aria-checked={value === option.mode}
            data-testid={option.testId}
            onClick={() => onChange(option.mode)}
            className={cn(
              "rounded-[5px] px-3 py-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === option.mode
                ? "bg-accent font-medium"
                : "text-muted-foreground hover:bg-accent",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}
