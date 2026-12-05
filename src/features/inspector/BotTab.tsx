// Bot tab of the inspector (change bots-openrouter, design 5.2): face, description, model, policy, group.
// Plan bots (change bot-plan) add the output and the auto apply settings. Library robots
// (change library-robots) add the scope and offer the text output only.
import { useEffect, useState } from "react";
import { listModels } from "@/ai/models";
import { useAppStore } from "@/app/store";
import { isPlanBot } from "@/domain/plan";
import { markdownAsTyped } from "@/domain/text";
import type { LibraryScope, RobotInputPolicy, RobotOutput } from "@/domain/types";
import { NEW_ROBOT_BODY, PLAN_BOT_TEMPLATE } from "@/features/dock/builtins";
import { markdownToDoc } from "@/features/editor/markdown";
import { FacePicker } from "./FacePicker";
import { Button } from "@/ui/button";
import { Checkbox } from "@/ui/checkbox";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Switch } from "@/ui/switch";
import { Textarea } from "@/ui/textarea";

export interface BotTabRobot {
  cardId: string;
  face: string;
  description: string;
  inputPolicy: RobotInputPolicy;
  model: string;
  group: string | null;
  output: RobotOutput;
  autoApply: boolean;
  library: LibraryScope;
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <Label className="shrink-0">{label}</Label>
      {children}
    </div>
  );
}

/** recipeMd: the recipe body, to hint about the {{library}} variable. */
export function BotTab({ robot, recipeMd = "" }: { robot: BotTabRobot; recipeMd?: string }) {
  const updateRobot = useAppStore((s) => s.updateRobot);
  const updateCardBody = useAppStore((s) => s.updateCardBody);
  const removeBot = useAppStore((s) => s.removeBot);
  const [description, setDescription] = useState(robot.description);
  const [group, setGroup] = useState(robot.group ?? "");
  // The starter body is replaceable: the plan template takes its place (change bot-plan).
  const [isStarterBody, setIsStarterBody] = useState(false);
  useEffect(() => {
    let alive = true;
    void useAppStore
      .getState()
      .repos?.cards.get(robot.cardId)
      .then((card) => {
        if (alive) setIsStarterBody(card?.bodyMd === NEW_ROBOT_BODY);
      });
    return () => {
      alive = false;
    };
  }, [robot.cardId]);
  // "custom" is a select state only: the stored value is the free model id.
  const isCustom = robot.model !== "default" && robot.model !== "cheap";
  const [customModel, setCustomModel] = useState(isCustom ? robot.model : "");
  const allowedModels = useAppStore((s) => s.settings.allowedModels);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let alive = true;
    void listModels().then((list) => {
      if (alive) setModels(list.map((model) => ({ id: model.id, name: model.name })));
    });
    return () => {
      alive = false;
    };
  }, []);
  // The model list of the settings limits what the bots can use; empty means every model.
  const modelOptions = (allowedModels.length > 0 ? allowedModels : models.map((model) => model.id)).map((id) => ({ id }));

  function patch(patch: Partial<BotTabRobot>): void {
    void updateRobot(robot.cardId, patch);
  }

  /** Switching to plan turns the untouched starter body into the intent driven template. */
  function setOutput(next: RobotOutput): void {
    patch({ output: next });
    if (next === "plan" && isStarterBody) {
      void updateCardBody(robot.cardId, markdownToDoc(PLAN_BOT_TEMPLATE), PLAN_BOT_TEMPLATE);
      setIsStarterBody(false);
    }
  }

  const isLibrary = robot.inputPolicy === "library";
  const usesLibrary = markdownAsTyped(recipeMd).includes("{{library}}");

  /** A library robot has no plan output: switching a plan bot to library resets it to text. */
  function setPolicy(next: RobotInputPolicy): void {
    patch(next === "library" && robot.output === "plan" ? { inputPolicy: next, output: "text", autoApply: false } : { inputPolicy: next });
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-4" data-testid="bot-tab">
      <div className="flex flex-col gap-2">
        <Label>Face</Label>
        <FacePicker face={robot.face} onChange={(face) => patch({ face })} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="bot-description">Description</Label>
        <Textarea
          id="bot-description"
          data-testid="bot-description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          onBlur={() => {
            if (description !== robot.description) patch({ description });
          }}
          placeholder="Shown in the tooltip on the dock"
          rows={2}
        />
      </div>

      <Row label="Model">
        <Select
          value={isCustom ? "custom" : robot.model}
          onValueChange={(next) => {
            if (next === "custom") {
              patch({ model: customModel === "" ? "openrouter/auto" : customModel });
              return;
            }
            patch({ model: next });
          }}
        >
          <SelectTrigger data-testid="bot-model" aria-label="Model" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">Default model</SelectItem>
            <SelectItem value="cheap">Cheap model</SelectItem>
            <SelectItem value="custom">Custom model id</SelectItem>
          </SelectContent>
        </Select>
      </Row>
      {isCustom && (
        <div className="ml-auto flex w-52 flex-col gap-1">
          <Input
            data-testid="bot-model-custom"
            list="bot-model-ids"
            value={customModel}
            placeholder="openrouter/auto"
            onChange={(event) => setCustomModel(event.target.value)}
            onBlur={() => {
              const trimmed = customModel.trim();
              if (trimmed !== "" && trimmed !== robot.model) patch({ model: trimmed });
            }}
          />
          <datalist id="bot-model-ids">
            {modelOptions.map((model) => (
              <option key={model.id} value={model.id} />
            ))}
          </datalist>
        </div>
      )}

      <Row label="Input policy">
        <Select
          value={robot.inputPolicy}
          onValueChange={(next) => setPolicy(next as RobotInputPolicy)}
        >
          <SelectTrigger data-testid="bot-policy" aria-label="Input policy" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="selection">Selection</SelectItem>
            <SelectItem value="board">Whole board</SelectItem>
            <SelectItem value="library">Whole library</SelectItem>
          </SelectContent>
        </Select>
      </Row>
      {!isLibrary && usesLibrary && (
        <p data-testid="bot-library-hint" className="text-xs text-muted-foreground">
          This recipe uses {"{{library}}"}. Choose Whole library to fill it.
        </p>
      )}
      {isLibrary && (
        <>
          <Row label="Since">
            <Select
              value={robot.library.sinceDays === null ? "all" : String(robot.library.sinceDays)}
              onValueChange={(next) =>
                patch({ library: { ...robot.library, sinceDays: next === "all" ? null : Number(next) } })
              }
            >
              <SelectTrigger data-testid="bot-library-since" aria-label="Since" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">7 days</SelectItem>
                <SelectItem value="30">30 days</SelectItem>
                <SelectItem value="all">All</SelectItem>
              </SelectContent>
            </Select>
          </Row>
          <div className="flex items-center gap-2">
            <Checkbox
              id="bot-library-archived"
              data-testid="bot-library-archived"
              checked={robot.library.includeArchived}
              onCheckedChange={(value) => patch({ library: { ...robot.library, includeArchived: value === true } })}
            />
            <Label htmlFor="bot-library-archived">Include archived cards</Label>
          </div>
          {!usesLibrary && (
            <p data-testid="bot-library-appended" className="text-xs text-muted-foreground">
              The library is added after the recipe.
            </p>
          )}
        </>
      )}

      <Row label="Output">
        <Select
          value={robot.output}
          onValueChange={(next) => setOutput(next as RobotOutput)}
        >
          <SelectTrigger data-testid="bot-output" aria-label="Output" className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="text">Text: the answer is a card</SelectItem>
            <SelectItem value="plan" disabled={isLibrary}>
              Plan: the answer reorganizes the board
            </SelectItem>
          </SelectContent>
        </Select>
      </Row>
      {isPlanBot(robot) && (
        <div className="flex items-center justify-between gap-4">
          <Label className="shrink-0">Apply without asking</Label>
          <Switch
            data-testid="bot-auto-apply"
            checked={robot.autoApply}
            onCheckedChange={(value) => patch({ autoApply: value === true })}
          />
        </div>
      )}
      {isPlanBot(robot) && (
        <p className="text-xs text-muted-foreground">
          The answer must be a JSON plan. You review it in a dialog before it touches the board, unless the switch is on.
        </p>
      )}

      <Row label="Group">
        <Input
          data-testid="bot-group"
          value={group}
          placeholder="For example: Review"
          onChange={(event) => setGroup(event.target.value)}
          onBlur={() => {
            const trimmed = group.trim();
            if (trimmed !== (robot.group ?? "")) patch({ group: trimmed === "" ? null : trimmed });
          }}
          className="w-52"
        />
      </Row>

      <div className="flex justify-end">
        <Button variant="outline" className="text-destructive" data-testid="bot-remove" onClick={() => void removeBot(robot.cardId)}>
          Remove bot
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">The card stays, as a plain recipe.</p>
    </div>
  );
}
