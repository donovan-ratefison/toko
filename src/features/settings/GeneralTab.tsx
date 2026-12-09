// General tab of the settings page: copy options (design 3.3), the ephemeral board sweep, the board click, and the
// send options of the agents (Direct agents, Herdr and Herdr 2), shown when one of them is on in Settings > Features.
import type { CopyFormat } from "@/app/state";
import { EPHEMERAL_BOARD_NAME } from "@/domain/ephemeral";
import { useAppStore } from "@/app/store";
import { Label } from "@/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/select";
import { Switch } from "@/ui/switch";

export function GeneralTab() {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const { herdr } = settings;
  const agentsOn = herdr.enabled || herdr.hc.enabled || herdr.direct.enabled;
  const sendOptions = [
    { id: "herdr-reply-card-default", label: "Reply card", help: "Start value of the switch on each sent card.", key: "replyCardDefault" },
    { id: "herdr-mark-sent", label: "Mark card as sent after send", help: "Sets the card status to Sent when the agent accepts the card.", key: "markSentOnSend" },
    {
      id: "herdr-clear-new-topics",
      label: "Clear context for a new topic",
      help: "Checks Clear context first in the send dialog, except for a follow-up to the same agent.",
      key: "clearNewTopics",
    },
  ] as const;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-medium">Copy</h2>
        <p className="text-xs text-muted-foreground">What the Copy action puts in the clipboard.</p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="setting-copy-format">Copy format</Label>
        <Select
          value={settings.copyFormat}
          onValueChange={(value) => setSettings({ copyFormat: value as CopyFormat })}
        >
          <SelectTrigger
            id="setting-copy-format"
            size="sm"
            data-testid="setting-copy-format"
            className="w-32"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="markdown">Markdown</SelectItem>
            <SelectItem value="plain">Plain text</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="setting-mark-sent">Mark card as sent after copy</Label>
        <Switch
          id="setting-mark-sent"
          data-testid="setting-mark-sent"
          checked={settings.markSentOnCopy}
          onCheckedChange={(checked) => setSettings({ markSentOnCopy: checked })}
        />
      </div>

      <div>
        <h2 className="text-sm font-medium">{EPHEMERAL_BOARD_NAME} board</h2>
        <p className="text-xs text-muted-foreground">
          The daily board: at the first start of the day, its cards are detached. They stay in the library.
        </p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor="setting-sweep-ephemeral">Detach the cards at the first start of the day</Label>
        <Switch
          id="setting-sweep-ephemeral"
          data-testid="setting-sweep-ephemeral"
          checked={settings.sweepEphemeral}
          onCheckedChange={(checked) => setSettings({ sweepEphemeral: checked })}
        />
      </div>

      <div>
        <h2 className="text-sm font-medium">Board</h2>
        <p className="text-xs text-muted-foreground">What a click on the board does.</p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Label htmlFor="setting-board-click-closes">Click on the board background closes the floating windows</Label>
          <p id="setting-board-click-closes-description" className="text-xs text-muted-foreground">
            Closes the floating editors and the terminal previews. The text stays saved.
          </p>
        </div>
        <Switch
          id="setting-board-click-closes"
          data-testid="setting-board-click-closes"
          aria-describedby="setting-board-click-closes-description"
          checked={settings.boardClickClosesWindows}
          onCheckedChange={(checked) => setSettings({ boardClickClosesWindows: checked })}
        />
      </div>

      {agentsOn && (
        <>
          <div>
            <h2 className="text-sm font-medium">Sends to agents</h2>
            <p className="text-xs text-muted-foreground">For the direct agents, Herdr and Herdr 2.</p>
          </div>
          {sendOptions.map((option) => (
            <div key={option.id} className="flex items-center justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <Label htmlFor={option.id}>{option.label}</Label>
                <p id={`${option.id}-description`} className="text-xs text-muted-foreground">
                  {option.help}
                </p>
              </div>
              <Switch
                id={option.id}
                data-testid={option.id}
                aria-describedby={`${option.id}-description`}
                checked={herdr[option.key]}
                onCheckedChange={(checked) => setSettings({ herdr: { ...herdr, [option.key]: checked } })}
              />
            </div>
          ))}
        </>
      )}
    </section>
  );
}
