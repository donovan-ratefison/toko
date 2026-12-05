// AI integration tab of the settings (change bots-openrouter, rounds 2 to 7):
// OpenRouter key and base URL, model list, Default and Cheap models picked from the list,
// connection test, global system prompt (rich text).
import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { useAppStore } from "@/app/store";
import { errorText } from "@/app/context";
import {
  clearApiKey,
  createProvider,
  keyringMissing,
  readApiKey,
  resolveProviderConfig,
  saveApiKey,
  OPENROUTER_BASE_URL,
  OPENROUTER_BASE_URL_SETTING,
} from "@/ai";
import { listModels } from "@/ai/models";
import { MarkdownEditor } from "@/features/editor/MarkdownEditor";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { cn } from "@/lib/utils";

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** One settings row: label and help on the left, control on the right, aligned on one baseline. */
function Row({
  label,
  htmlFor,
  help,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={htmlFor} className="text-sm">
          {label}
        </Label>
        {help !== undefined && <p className="text-xs text-muted-foreground">{help}</p>}
      </div>
      {children}
    </div>
  );
}

export function AiTab() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [noKeyring, setNoKeyring] = useState(false);
  const [keyDraft, setKeyDraft] = useState("");
  const [baseUrlDraft, setBaseUrlDraft] = useState("");
  const [defaultModel, setDefaultModel] = useState(settings.model ?? "");
  const [cheapModel, setCheapModel] = useState(settings.cheapModel ?? "");
  const [globalPrompt, setGlobalPrompt] = useState(settings.systemPrompt);
  const [allowedModels, setAllowedModels] = useState<string[]>(settings.allowedModels);
  const [addingModel, setAddingModel] = useState(false);
  const [modelDraft, setModelDraft] = useState("");
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [test, setTest] = useState<{ phase: "idle" | "running" | "ok" | "error"; detail: string } | null>(null);

  useEffect(() => {
    let alive = true;
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    void Promise.all([readApiKey(repos), repos.appSettings.get(OPENROUTER_BASE_URL_SETTING), keyringMissing()]).then(
      ([key, baseUrl, missing]) => {
        if (!alive) return;
        setHasKey(key !== null && key.trim() !== "");
        setBaseUrlDraft(baseUrl ?? "");
        setNoKeyring(missing);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void listModels().then((list) => {
      if (alive) setModels(list.map((model) => ({ id: model.id, name: model.name })));
    });
    return () => {
      alive = false;
    };
  }, []);

  async function saveKey(): Promise<void> {
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    const trimmed = keyDraft.trim();
    if (trimmed === "") return;
    await saveApiKey(repos, trimmed);
    setKeyDraft("");
    setHasKey(true);
  }

  async function clearKey(): Promise<void> {
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    await clearApiKey(repos);
    setKeyDraft("");
    setHasKey(false);
  }

  async function saveBaseUrl(): Promise<void> {
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    const trimmed = baseUrlDraft.trim();
    if (trimmed === "") await repos.appSettings.delete(OPENROUTER_BASE_URL_SETTING);
    else await repos.appSettings.set(OPENROUTER_BASE_URL_SETTING, trimmed);
  }

  function addModel(): void {
    const trimmed = modelDraft.trim();
    if (trimmed === "" || allowedModels.includes(trimmed)) {
      setModelDraft("");
      setAddingModel(false);
      return;
    }
    const next = [...allowedModels, trimmed];
    setAllowedModels(next);
    setSettings({ allowedModels: next });
    setModelDraft("");
    setAddingModel(false);
  }

  function removeModel(id: string): void {
    const next = allowedModels.filter((model) => model !== id);
    setAllowedModels(next);
    const patch: Partial<typeof settings> = { allowedModels: next };
    // A removed model cannot stay as Default or Cheap.
    if (settings.model === id) patch.model = null;
    if (settings.cheapModel === id) patch.cheapModel = null;
    setSettings(patch);
    if (defaultModel === id) setDefaultModel("");
    if (cheapModel === id) setCheapModel("");
  }

  /** One tiny real call: checks the key, the base URL and the Default model in one go. */
  async function testConnection(): Promise<void> {
    const repos = useAppStore.getState().repos;
    if (repos === null) return;
    const config = await resolveProviderConfig(repos);
    if (config.apiKey === null || config.apiKey.trim() === "") {
      setTest({ phase: "error", detail: "No API key stored. Save a key first." });
      return;
    }
    setTest({ phase: "running", detail: "Calling the model..." });
    const provider = createProvider(config);
    const model = settings.model ?? "openrouter/auto";
    const started = performance.now();
    const controller = new AbortController();
    try {
      const result = await provider.run(
        {
          provider: provider.id,
          model,
          system: "You are a connection test. Answer with ok.",
          user: "ok",
          signal: controller.signal,
          params: { maxTokens: 10 },
        },
        () => undefined,
      );
      const ms = Math.round(performance.now() - started);
      const cost = result.usage.costUsd === null ? "" : `, ${result.usage.costUsd.toFixed(4)} dollars`;
      setTest({ phase: "ok", detail: `${model} answered in ${ms} ms (${result.usage.outputTokens} tokens${cost}).` });
    } catch (error) {
      setTest({ phase: "error", detail: errorText(error) });
    }
  }

  // The pickers follow the model list: you pick from OpenRouter which models are allowed,
  // then Default and Cheap are chosen among them. Empty list: nothing to pick yet.
  const pickableModels = allowedModels.map((id) => ({ id }));

  return (
    <div className="flex flex-col gap-8" data-testid="settings-ai">
      <Section
        title="OpenRouter"
        description="One key gives access to many models. On the desktop the key is in the system keyring, never in exports."
      >
        <div className="flex flex-col gap-4">
          <Row
            label="API key"
            htmlFor="setting-ai-key"
            help={hasKey === true ? "Stored. The robots call OpenRouter." : "Not set. The robots run on the mock provider."}
          >
            <div className="flex items-center gap-2">
              <Input
                id="setting-ai-key"
                type="password"
                data-testid="setting-ai-key"
                value={keyDraft}
                placeholder={hasKey === true ? "Replace the saved key" : "sk-or-..."}
                onChange={(event) => setKeyDraft(event.target.value)}
                className="w-72"
              />
              <Button variant="outline" data-testid="setting-ai-key-save" disabled={keyDraft.trim() === ""} onClick={() => void saveKey()}>
                Save
              </Button>
              <Button variant="outline" data-testid="setting-ai-key-clear" disabled={hasKey !== true} onClick={() => void clearKey()}>
                Clear
              </Button>
            </div>
          </Row>
          {noKeyring && (
            <p data-testid="setting-ai-no-keyring" className="-mt-2 text-xs text-muted-foreground">
              No system keyring found. The key is stored in the Toko database.
            </p>
          )}
          <Row
            label="Base URL"
            htmlFor="setting-ai-base-url"
            help="Empty uses the default. Any OpenAI-compatible server works, for example Ollama local."
          >
            <div className="flex items-center gap-2">
              <Input
                id="setting-ai-base-url"
                data-testid="setting-ai-base-url"
                value={baseUrlDraft}
                placeholder={OPENROUTER_BASE_URL}
                onChange={(event) => setBaseUrlDraft(event.target.value)}
                className="w-72"
              />
              <Button variant="outline" onClick={() => void saveBaseUrl()}>
                Save
              </Button>
            </div>
          </Row>
        </div>
      </Section>

      <Section
        title="Model list"
        description="Add the models you use. They are the ones offered to the bots and the runs, and the pool the Default and Cheap models are picked from."
      >
        <div
          data-testid="setting-ai-models"
          className={cn(
            "flex flex-col gap-1 rounded-md border border-dashed border-border p-3",
            allowedModels.length > 0 && "border-solid",
          )}
        >
          {allowedModels.length === 0 && (
            <p className="px-1 text-xs text-muted-foreground">No models are configured. Add a model to use it in bots.</p>
          )}
          {allowedModels.map((id) => (
            <div key={id} className="flex h-8 items-center justify-between gap-2 rounded px-1 hover:bg-accent">
              <span className="truncate font-mono text-xs">{id}</span>
              <button
                type="button"
                data-testid={`setting-ai-model-remove-${id}`}
                aria-label={`Remove ${id}`}
                onClick={() => removeModel(id)}
                className="rounded p-1 text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </div>
          ))}
          {addingModel ? (
            <div className="flex items-center gap-2 pt-1">
              <Input
                list="ai-model-ids"
                data-testid="setting-ai-model-input"
                value={modelDraft}
                placeholder="Pick a model from OpenRouter"
                autoFocus
                onChange={(event) => setModelDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") addModel();
                }}
                className="h-8 flex-1 font-mono text-xs"
              />
              <datalist id="ai-model-ids">
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
              </datalist>
              <Button size="sm" data-testid="setting-ai-model-confirm" disabled={modelDraft.trim() === ""} onClick={addModel}>
                Add
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setModelDraft("");
                  setAddingModel(false);
                }}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="mt-1 w-full justify-start border-dashed text-muted-foreground"
              data-testid="setting-ai-model-add"
              onClick={() => setAddingModel(true)}
            >
              <Plus aria-hidden className="size-3.5" />
              Add model
            </Button>
          )}
        </div>
      </Section>

      <Section title="Models" description="Used by the robots. Pick the Default and Cheap models from your list.">
        <div className="flex flex-col gap-4">
          <Row label="Default model" htmlFor="setting-ai-default-model" help="The model of the robots, unless a bot picks its own.">
            <Select
              value={defaultModel === "" ? undefined : defaultModel}
              onValueChange={(next) => {
                setDefaultModel(next);
                setSettings({ model: next });
              }}
            >
              <SelectTrigger
                id="setting-ai-default-model"
                data-testid="setting-ai-default-model"
                disabled={allowedModels.length === 0}
                className="w-72"
              >
                <SelectValue placeholder={allowedModels.length > 0 ? "Pick from your list" : "Add models to your list first"} />
              </SelectTrigger>
              <SelectContent>
                {pickableModels.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label="Cheap model" htmlFor="setting-ai-cheap-model" help="For small tasks: card titles and light bots.">
            <Select
              value={cheapModel === "" ? undefined : cheapModel}
              onValueChange={(next) => {
                setCheapModel(next);
                setSettings({ cheapModel: next });
              }}
            >
              <SelectTrigger
                id="setting-ai-cheap-model"
                data-testid="setting-ai-cheap-model"
                disabled={allowedModels.length === 0}
                className="w-72"
              >
                <SelectValue placeholder={allowedModels.length > 0 ? "Pick from your list" : "Add models to your list first"} />
              </SelectTrigger>
              <SelectContent>
                {pickableModels.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row label="Connection" htmlFor="setting-ai-test" help="Sends a tiny request to the Default model.">
            <Button
              variant="outline"
              data-testid="setting-ai-test"
              disabled={test?.phase === "running"}
              onClick={() => void testConnection()}
            >
              {test?.phase === "running" && <Loader2 aria-hidden className="size-4 animate-spin" />}
              Test connection
            </Button>
          </Row>
          {test !== null && (
            <p
              data-testid="setting-ai-test-status"
              className={cn(
                "-mt-2 text-xs",
                test.phase === "ok" && "text-emerald-600 dark:text-emerald-400",
                test.phase === "error" && "text-destructive",
                test.phase === "running" && "text-muted-foreground",
              )}
            >
              {test.detail}
            </p>
          )}
        </div>
      </Section>

      <Section
        title="System prompt"
        description="Prepended to every robot run, before the board prompt. Formatted text stays formatted in the prompt."
      >
        <MarkdownEditor
          value={globalPrompt}
          onChange={(markdown) => {
            setGlobalPrompt(markdown);
            setSettings({ systemPrompt: markdown });
          }}
          ariaLabel="Global system prompt"
          testId="setting-ai-system-prompt"
          placeholder="For example: Leave out filler words and marketing language."
        />
      </Section>
    </div>
  );
}
