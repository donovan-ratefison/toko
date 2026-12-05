// Editor of the cleanup and move rules of one board (change board-rules).
// The dialog owns the draft: every change goes up through onChange, Save writes it.
// Rules collapse to one row; the edit icon expands one rule at a time.
import { useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useAppStore } from "@/app/store";
import { DATE_TOKEN, moveMatchCount, ruleMatchCount } from "@/domain/board-rules";
import { CARD_STATUSES, STATUS_LABELS } from "@/domain/card";
import { newId } from "@/domain/ids";
import type { BoardRules, CleanupAction, CleanupRule, CleanupTrigger, Frame, Label as BoardLabel, MoveRule, MoveTrigger } from "@/domain/types";
import { TagChip } from "@/features/common/TagChip";
import { TagPicker } from "@/features/common/TagPicker";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Switch } from "@/ui/switch";

const CLEANUP_TRIGGER_LABELS: Record<CleanupTrigger, string> = {
  status: "On status change",
  date: "By date",
};

const CLEANUP_ACTION_LABELS: Record<CleanupAction, string> = {
  archive: "Archive",
  detach: "Detach from board",
  delete: "Delete",
};

const MOVE_TRIGGER_LABELS: Record<MoveTrigger, string> = {
  daily: "Daily pass",
  change: "On change",
};

/** Select value of the "custom label" choice: not a label text, just the free input trigger. */
const CUSTOM_LABEL = "__custom__";
/** Select value of the "new frame" choice: the rule names a frame to create at the first run. */
const NEW_FRAME = "__new__";

export function emptyRules(): BoardRules {
  return { cleanup: [], moves: [] };
}

export function rulesAreEmpty(rules: BoardRules): boolean {
  return rules.cleanup.length === 0 && rules.moves.length === 0;
}

interface EditorProps {
  rules: BoardRules;
  /** Labels of the edited board, createdAt ascending: the move rules offer them as targets. */
  labels: BoardLabel[];
  /** Frames of the edited board, createdAt ascending: the move rules offer them as targets. */
  frames: Frame[];
  /** False when the edited board is not the open one: the live match counts stay hidden. */
  showCounts: boolean;
  onChange(rules: BoardRules): void;
}

export function BoardRulesEditor({ rules, labels, frames, showCounts, onChange }: EditorProps) {
  const tags = useAppStore((s) => s.tags);
  const cards = useAppStore((s) => s.cards);
  const cardTags = useAppStore((s) => s.cardTags);
  const placements = useAppStore((s) => s.placements);
  const [openRuleId, setOpenRuleId] = useState<string | null>(null);
  const tagIdsOf = (cardId: string): string[] => cardTags[cardId] ?? [];
  const countOf = (rule: CleanupRule): number => ruleMatchCount(rule, Object.values(cards), tagIdsOf, new Date());
  const moveCountOf = (rule: MoveRule): number => moveMatchCount(rule, placements, (cardId) => cards[cardId], tagIdsOf);

  /** Which select entry the rule points at: the date token, a label of the board, or the free input. */
  function targetValueOf(rule: MoveRule): string {
    if (rule.labelText === DATE_TOKEN) return DATE_TOKEN;
    if (labels.some((label) => label.text === rule.labelText)) return rule.labelText;
    return CUSTOM_LABEL;
  }

  function patchCleanup(id: string, patch: Partial<CleanupRule>): void {
    onChange({ ...rules, cleanup: rules.cleanup.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) });
  }

  function patchMove(id: string, patch: Partial<MoveRule>): void {
    onChange({ ...rules, moves: rules.moves.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) });
  }

  function addCleanup(): void {
    const rule: CleanupRule = { id: newId(), name: "New rule", trigger: "date", statuses: [], tagIds: [], untouchedDays: 30, action: "detach", enabled: true };
    onChange({ ...rules, cleanup: [...rules.cleanup, rule] });
    setOpenRuleId(rule.id);
  }

  function addMove(): void {
    const rule: MoveRule = { id: newId(), name: "New rule", trigger: "daily", statuses: [], tagIds: [], targetKind: "label", frameId: null, frameTitle: null, labelText: "To send", enabled: true };
    onChange({ ...rules, moves: [...rules.moves, rule] });
    setOpenRuleId(rule.id);
  }

  /** One line about what the rule asks for: statuses and tag count. */
  function conditionSummary(statuses: string[], tagIds: string[]): string {
    const statusPart = statuses.length === 0 ? "every status" : statuses.map((status) => STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? status).join(", ");
    const tagPart = tagIds.length === 0 ? "every tag" : tagIds.length === 1 ? "1 tag" : `${tagIds.length} tags`;
    return `${statusPart}, ${tagPart}`;
  }

  function cleanupSummary(rule: CleanupRule): string {
    const trigger = rule.trigger === "status" ? CLEANUP_TRIGGER_LABELS.status : `${CLEANUP_TRIGGER_LABELS.date}, untouched for ${rule.untouchedDays ?? 0} d`;
    return `${trigger}; ${conditionSummary(rule.statuses, rule.tagIds)}; ${CLEANUP_ACTION_LABELS[rule.action]}`;
  }

  function moveSummary(rule: MoveRule): string {
    if ((rule.targetKind ?? "label") === "frame") {
      const frame = rule.frameId === null ? undefined : frames.find((candidate) => candidate.id === rule.frameId);
      const name = (rule.frameTitle ?? "").trim();
      const target =
        frame !== undefined ? `the frame "${frame.title}"`
        : name !== "" ? `a new frame "${name}"`
        : rule.frameId !== null ? "a missing frame"
        : "no frame";
      return `${MOVE_TRIGGER_LABELS[rule.trigger ?? "daily"]}; ${conditionSummary(rule.statuses, rule.tagIds)}; into ${target}`;
    }
    const target = rule.labelText === "" ? "no label" : rule.labelText === DATE_TOKEN ? "the current date" : rule.labelText;
    return `${MOVE_TRIGGER_LABELS[rule.trigger ?? "daily"]}; ${conditionSummary(rule.statuses, rule.tagIds)}; under ${target}`;
  }

  /** Which select entry the frame target points at: an existing frame, or the creation input. */
  function frameValueOf(rule: MoveRule): string {
    if (rule.frameId !== null) {
      return frames.some((frame) => frame.id === rule.frameId) ? rule.frameId : NEW_FRAME;
    }
    return (rule.frameTitle ?? "").trim() !== "" ? NEW_FRAME : frames[0]?.id ?? NEW_FRAME;
  }

  /** The tag facets of one rule: pills with remove, and a search button that adds a pill. */
  function tagPills(tagIds: string[], toggle: (tagId: string) => void) {
    const chosen = tagIds
      .map((tagId) => tags.find((tag) => tag.id === tagId))
      .filter((tag) => tag !== undefined);
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {chosen.map((tag) => (
          <TagChip key={tag.id} tag={tag} onRemove={() => toggle(tag.id)} />
        ))}
        <TagPicker
          activeTagIds={tagIds}
          onPickTag={(tag) => toggle(tag.id)}
        >
          <Button variant="outline" size="sm" data-testid="add-tag-pill" aria-label="Add tag">
            <Search aria-hidden /> Add tag
          </Button>
        </TagPicker>
      </div>
    );
  }

  function statusToggles(statuses: string[], toggle: (status: string) => void) {
    return (
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {CARD_STATUSES.map((status) => (
          <label key={status} className="flex cursor-pointer items-center gap-1.5 text-xs">
            <Checkbox
              checked={statuses.includes(status)}
              onCheckedChange={() => toggle(status)}
              aria-label={STATUS_LABELS[status]}
            />
            {STATUS_LABELS[status]}
          </label>
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2" data-testid="board-cleanup-rules">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Cleanup rules</h3>
          <Button variant="outline" size="sm" data-testid="add-cleanup-rule" onClick={addCleanup}>
            <Plus aria-hidden /> Add cleanup rule
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Empty statuses and empty tags match everything. The first matching rule wins.
        </p>
        {rules.cleanup.map((rule) => {
          const expanded = openRuleId === rule.id;
          return (
            <div key={rule.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <div className="flex items-center gap-2">
                {expanded ? (
                  <Input
                    value={rule.name}
                    onChange={(event) => patchCleanup(rule.id, { name: event.target.value })}
                    aria-label="Rule name"
                    className="h-8 flex-1"
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{rule.name}</span>
                )}
                <span className="hidden min-w-0 flex-[2] truncate text-xs text-muted-foreground sm:block">{cleanupSummary(rule)}</span>
                <Switch checked={rule.enabled} onCheckedChange={(value) => patchCleanup(rule.id, { enabled: value === true })} aria-label="Rule enabled" />
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={expanded ? `Close rule ${rule.name}` : `Edit rule ${rule.name}`}
                  aria-expanded={expanded}
                  data-testid="rule-edit-toggle"
                  onClick={() => setOpenRuleId(expanded ? null : rule.id)}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete rule ${rule.name}`}
                  onClick={() => {
                    if (openRuleId === rule.id) setOpenRuleId(null);
                    onChange({ ...rules, cleanup: rules.cleanup.filter((candidate) => candidate.id !== rule.id) });
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              {expanded && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={rule.trigger} onValueChange={(next) => patchCleanup(rule.id, { trigger: next as CleanupTrigger })}>
                      <SelectTrigger aria-label="Trigger" className="h-8 w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(CLEANUP_TRIGGER_LABELS) as CleanupTrigger[]).map((trigger) => (
                          <SelectItem key={trigger} value={trigger}>
                            {CLEANUP_TRIGGER_LABELS[trigger]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={rule.action} onValueChange={(next) => patchCleanup(rule.id, { action: next as CleanupAction })}>
                      <SelectTrigger aria-label="Action" className="h-8 w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(CLEANUP_ACTION_LABELS) as CleanupAction[]).map((action) => (
                          <SelectItem key={action} value={action}>
                            {CLEANUP_ACTION_LABELS[action]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {rule.trigger === "date" && (
                      <Label className="flex items-center gap-2 text-xs text-muted-foreground">
                        Untouched for
                        <Input
                          type="number"
                          min={0}
                          value={rule.untouchedDays ?? 0}
                          onChange={(event) => patchCleanup(rule.id, { untouchedDays: Math.max(0, Math.floor(Number(event.target.value) || 0)) })}
                          aria-label="Days untouched"
                          className="h-8 w-20"
                        />
                        days
                      </Label>
                    )}
                  </div>
                  {statusToggles(rule.statuses, (status) =>
                    patchCleanup(rule.id, {
                      statuses: rule.statuses.includes(status as CleanupRule["statuses"][number])
                        ? rule.statuses.filter((candidate) => candidate !== status)
                        : [...rule.statuses, status as CleanupRule["statuses"][number]],
                    }),
                  )}
                  {tagPills(rule.tagIds, (tagId) =>
                    patchCleanup(rule.id, {
                      tagIds: rule.tagIds.includes(tagId) ? rule.tagIds.filter((candidate) => candidate !== tagId) : [...rule.tagIds, tagId],
                    }),
                  )}
                  {showCounts && <MatchCount n={countOf(rule)} />}
                </>
              )}
            </div>
          );
        })}
      </section>

      <section className="flex flex-col gap-2" data-testid="board-move-rules">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">Move rules</h3>
          <Button variant="outline" size="sm" data-testid="add-move-rule" onClick={addMove}>
            <Plus aria-hidden /> Add move rule
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Matching free cards park in a grid under the target label, created when missing.
          "Current date" follows the day at each run. "On change" moves the card as soon as its
          status or tags start matching; "Daily pass" waits for the daily pass or a manual apply.
        </p>
        {rules.moves.map((rule) => {
          const expanded = openRuleId === rule.id;
          return (
            <div key={rule.id} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <div className="flex items-center gap-2">
                {expanded ? (
                  <Input
                    value={rule.name}
                    onChange={(event) => patchMove(rule.id, { name: event.target.value })}
                    aria-label="Rule name"
                    className="h-8 flex-1"
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{rule.name}</span>
                )}
                <span className="hidden min-w-0 flex-[2] truncate text-xs text-muted-foreground sm:block">{moveSummary(rule)}</span>
                <Switch checked={rule.enabled} onCheckedChange={(value) => patchMove(rule.id, { enabled: value === true })} aria-label="Rule enabled" />
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={expanded ? `Close rule ${rule.name}` : `Edit rule ${rule.name}`}
                  aria-expanded={expanded}
                  data-testid="rule-edit-toggle"
                  onClick={() => setOpenRuleId(expanded ? null : rule.id)}
                >
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete rule ${rule.name}`}
                  onClick={() => {
                    if (openRuleId === rule.id) setOpenRuleId(null);
                    onChange({ ...rules, moves: rules.moves.filter((candidate) => candidate.id !== rule.id) });
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              {expanded && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value={rule.trigger ?? "daily"}
                      onValueChange={(next) => patchMove(rule.id, { trigger: next as MoveTrigger })}
                    >
                      <SelectTrigger aria-label="Move trigger" className="h-8 w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(MOVE_TRIGGER_LABELS) as MoveTrigger[]).map((trigger) => (
                          <SelectItem key={trigger} value={trigger}>
                            {MOVE_TRIGGER_LABELS[trigger]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select
                      value={rule.targetKind ?? "label"}
                      onValueChange={(next) =>
                        patchMove(rule.id, { targetKind: next as MoveRule["targetKind"], frameId: next === "frame" ? (frames[0]?.id ?? null) : null })
                      }
                    >
                      <SelectTrigger aria-label="Target kind" className="h-8 w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="label">Under a label</SelectItem>
                        <SelectItem value="frame">In a frame</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {(rule.targetKind ?? "label") === "frame" ? (
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs text-muted-foreground">Target frame</Label>
                      <Select
                        value={frameValueOf(rule)}
                        onValueChange={(next) =>
                          patchMove(rule.id, next === NEW_FRAME ? { frameId: null, frameTitle: "" } : { frameId: next, frameTitle: null })
                        }
                      >
                        <SelectTrigger aria-label="Target frame" className="h-8 w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {frames.map((frame) => (
                            <SelectItem key={frame.id} value={frame.id}>
                              {frame.title}
                            </SelectItem>
                          ))}
                          <SelectItem value={NEW_FRAME}>New frame...</SelectItem>
                        </SelectContent>
                      </Select>
                      {frameValueOf(rule) === NEW_FRAME && (
                        <Input
                          value={rule.frameTitle ?? ""}
                          onChange={(event) => patchMove(rule.id, { frameTitle: event.target.value })}
                          aria-label="New frame name"
                          placeholder="For example: Sprint. The frame is created at the first run."
                          className="h-8"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      <Label className="text-xs text-muted-foreground">Target label</Label>
                      <Select
                        value={targetValueOf(rule)}
                        onValueChange={(next) => patchMove(rule.id, { labelText: next === CUSTOM_LABEL ? "" : next })}
                      >
                        <SelectTrigger aria-label="Target label" className="h-8 w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={DATE_TOKEN}>Current date</SelectItem>
                          {[...new Set(labels.map((label) => label.text))]
                            .filter((text) => text !== "")
                            .map((text) => (
                              <SelectItem key={text} value={text}>
                                {text}
                              </SelectItem>
                            ))}
                          <SelectItem value={CUSTOM_LABEL}>Custom label...</SelectItem>
                        </SelectContent>
                      </Select>
                      {targetValueOf(rule) === CUSTOM_LABEL && (
                        <Input
                          value={rule.labelText}
                          onChange={(event) => patchMove(rule.id, { labelText: event.target.value })}
                          aria-label="Custom label text"
                          placeholder="For example: To send. A rule without label text parks nothing."
                          className="h-8"
                        />
                      )}
                    </div>
                  )}
                  {statusToggles(rule.statuses, (status) =>
                    patchMove(rule.id, {
                      statuses: rule.statuses.includes(status as MoveRule["statuses"][number])
                        ? rule.statuses.filter((candidate) => candidate !== status)
                        : [...rule.statuses, status as MoveRule["statuses"][number]],
                    }),
                  )}
                  {tagPills(rule.tagIds, (tagId) =>
                    patchMove(rule.id, {
                      tagIds: rule.tagIds.includes(tagId) ? rule.tagIds.filter((candidate) => candidate !== tagId) : [...rule.tagIds, tagId],
                    }),
                  )}
                  {showCounts && <MatchCount n={moveCountOf(rule)} />}
                </>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

function MatchCount({ n }: { n: number }) {
  return (
    <p className="text-xs text-muted-foreground" data-testid="rule-match-count">
      {n === 1 ? "1 card matches now" : `${n} cards match now`}
    </p>
  );
}
