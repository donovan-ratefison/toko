// Board settings dialog (change bots-openrouter, round 2): system prompt and background.
// Two tabs since the board rules (change board-rules): General, Cleanup.
// Opened from the board menu in the sidebar and from the pane menu.
import { useEffect, useState } from "react";
import { useAppStore } from "@/app/store";
import type { BoardBackground, BoardRules, Frame, Label as BoardLabel } from "@/domain/types";
import { MarkdownEditor } from "@/features/editor/MarkdownEditor";
import { BoardRulesEditor, emptyRules, rulesAreEmpty } from "@/features/shell/BoardRulesEditor";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";

const BACKGROUNDS: { value: string; label: string }[] = [
  { value: "default", label: "Use default" },
  { value: "dots", label: "Dots" },
  { value: "blueprint", label: "Blueprint" },
  { value: "notebook", label: "Notebook" },
];

export function BoardSettingsDialog() {
  const request = useAppStore((s) => s.boardSettingsRequest);
  const boards = useAppStore((s) => s.boards);
  const currentBoardId = useAppStore((s) => s.board?.id);
  const closeBoardSettings = useAppStore((s) => s.closeBoardSettings);
  const board = request === null ? undefined : boards.find((candidate) => candidate.id === request.boardId);
  const [promptDraft, setPromptDraft] = useState<string | null>(null);
  const [backgroundDraft, setBackgroundDraft] = useState<BoardBackground | null>(null);
  // Null: the rules were not touched in this opening; Save then leaves them alone.
  const [rulesDraft, setRulesDraft] = useState<BoardRules | null>(null);
  // Labels and frames of the edited board: the move rules offer them as targets.
  // The board id rides along, so a switch of board shows an empty list until its data arrives.
  const [loadedTargets, setLoadedTargets] = useState<{ boardId: string; labels: BoardLabel[]; frames: Frame[] } | null>(null);

  const boardId = request?.boardId;
  useEffect(() => {
    if (boardId === undefined) return;
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    let alive = true;
    void Promise.all([repos.boards.listLabels(boardId), repos.boards.listFrames(boardId)])
      .then(([labels, frames]) => {
        if (alive) setLoadedTargets({ boardId, labels, frames });
      })
      .catch(() => {
        // A missing board shows an empty proposal list: the custom input stays usable.
      });
    return () => {
      alive = false;
    };
  }, [boardId]);
  const boardLabels = loadedTargets !== null && loadedTargets.boardId === boardId ? loadedTargets.labels : [];
  const boardFrames = loadedTargets !== null && loadedTargets.boardId === boardId ? loadedTargets.frames : [];

  const prompt = promptDraft ?? board?.systemPrompt ?? "";
  const background = backgroundDraft ?? board?.background ?? null;
  const rules = rulesDraft ?? board?.rules ?? emptyRules();
  const rulesDirty = rulesDraft !== null;

  function resetDrafts(): void {
    setPromptDraft(null);
    setBackgroundDraft(null);
    setRulesDraft(null);
  }

  function save(): void {
    if (board === undefined) return;
    const store = useAppStore.getState();
    const trimmed = prompt.trim();
    void store.setBoardSystemPrompt(board.id, trimmed === "" ? null : trimmed);
    void store.setBoardBackground(board.id, background);
    if (rulesDraft !== null) void store.setBoardRules(board.id, rulesAreEmpty(rulesDraft) ? null : rulesDraft);
    resetDrafts();
    closeBoardSettings();
  }

  return (
    <Dialog
      open={request !== null && board !== undefined}
      onOpenChange={(value) => {
        if (!value) {
          resetDrafts();
          closeBoardSettings();
        }
      }}
    >
      <DialogContent data-testid="board-settings-dialog" className="sm:w-[680px] sm:max-w-[calc(100vw-2rem)]" aria-describedby={undefined}>
        {board !== undefined && (
          <>
            <DialogHeader>
              <DialogTitle>Board settings: {board.name}</DialogTitle>
              <DialogDescription className="sr-only">System prompt, background and rules of this board.</DialogDescription>
            </DialogHeader>

            <Tabs defaultValue="general">
              <TabsList>
                <TabsTrigger value="general" data-testid="board-settings-tab-general">
                  General
                </TabsTrigger>
                <TabsTrigger value="cleanup" data-testid="board-settings-tab-cleanup">
                  Cleanup
                </TabsTrigger>
              </TabsList>

              <TabsContent value="general" className="flex flex-col gap-4 pt-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="board-settings-prompt">System prompt</Label>
                  <p className="text-xs text-muted-foreground">
                    Prepended to every robot run on this board, after the global prompt and before the bot instruction.
                  </p>
                  <MarkdownEditor
                    value={prompt}
                    onChange={(markdown) => setPromptDraft(markdown)}
                    ariaLabel="Board system prompt"
                    testId="board-settings-prompt"
                    placeholder="For example: Answer like a caveman. Short sentences, simple words."
                  />
                </div>

                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor="board-settings-background">Background</Label>
                    <p className="text-xs text-muted-foreground">
                      Applies to this board only. "Use default" follows the default background from the appearance settings.
                    </p>
                  </div>
                  <Select
                    value={background ?? "default"}
                    onValueChange={(next) => setBackgroundDraft(next === "default" ? null : (next as BoardBackground))}
                  >
                    <SelectTrigger data-testid="board-settings-background" aria-label="Background" className="w-52">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BACKGROUNDS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              <TabsContent value="cleanup" className="flex flex-col gap-4 pt-2">
                {/* The rules scroll inside the dialog: a long list never pushes it off-screen.
                A plain scroll area: the radix one wraps the content in a display table, which
                let the truncated summaries widen the dialog past its edge. */}
                <div className="max-h-[60vh] overflow-y-auto pr-1">
                  <BoardRulesEditor
                    rules={rules}
                    labels={boardLabels}
                    frames={boardFrames}
                    showCounts={request?.boardId === currentBoardId}
                    onChange={setRulesDraft}
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-xs text-muted-foreground">
                    Rules run once a day at the first start of the day, and from the Tidy up dialog.
                  </p>
                  <Button
                    variant="outline"
                    data-testid="board-rules-apply-now"
                    disabled={rulesDirty}
                    title={rulesDirty ? "Save the rules first" : "Apply the saved rules now"}
                    onClick={() => void useAppStore.getState().applyBoardRules()}
                  >
                    Apply now
                  </Button>
                </div>
              </TabsContent>
            </Tabs>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  resetDrafts();
                  closeBoardSettings();
                }}
              >
                Cancel
              </Button>
              <Button data-testid="board-settings-save" onClick={save}>
                Save
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
