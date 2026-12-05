// Face picker of the Bot tab (change library-robots, design 7): a popover with three tabs,
// Emoji (quick picks and any emoji), Icons (Lucide search) and Image (upload, cropped square).
import { useState } from "react";
import { DynamicIcon, iconNames, type IconName } from "lucide-react/dynamic";
import { notify } from "@/app/notify";
import { firstGrapheme, ICON_FACE_PREFIX } from "@/domain/robot-face";
import { faceFromImageFile } from "@/features/common/face-image";
import { pickImageFiles } from "@/features/common/image-pick";
import { FACE_CHOICES } from "@/features/dock/builtins";
import { RobotFace } from "@/features/dock/RobotFace";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/tabs";

const SUGGESTED_ICONS: IconName[] = ["library", "book-open", "brain", "calendar-check", "search", "sparkles", "wrench", "list-checks"];
const MAX_ICON_RESULTS = 120;

/** Icon names that contain the query (case-insensitive), the suggestions for an empty query. */
export function searchIcons(query: string): IconName[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return SUGGESTED_ICONS;
  return iconNames.filter((name) => name.includes(needle)).slice(0, MAX_ICON_RESULTS);
}

const cellClass =
  "flex size-9 items-center justify-center rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function FacePicker({ face, onChange }: { face: string; onChange: (face: string) => void }) {
  const [emoji, setEmoji] = useState("");
  const [query, setQuery] = useState("");

  function applyEmoji(): void {
    const text = firstGrapheme(emoji);
    if (text !== "" && text !== face) onChange(text);
    setEmoji("");
  }

  async function upload(): Promise<void> {
    const [file] = await pickImageFiles();
    if (file === undefined) return;
    try {
      onChange(await faceFromImageFile(file));
    } catch (error) {
      notify(error instanceof Error ? error.message : "The image cannot be read");
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid="bot-face-trigger"
          aria-label="Change face"
          className={cn(cellClass, "size-10 border-border hover:border-muted-foreground/40")}
        >
          <RobotFace face={face} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-3">
        <Tabs defaultValue="emoji">
          <TabsList className="w-full">
            <TabsTrigger value="emoji">Emoji</TabsTrigger>
            <TabsTrigger value="icons">Icons</TabsTrigger>
            <TabsTrigger value="image">Image</TabsTrigger>
          </TabsList>

          <TabsContent value="emoji" className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-1.5">
              {FACE_CHOICES.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  data-testid={`bot-face-${choice}`}
                  aria-label={`Face ${choice}`}
                  aria-pressed={face === choice}
                  onClick={() => onChange(choice)}
                  className={cn(
                    cellClass,
                    "text-lg leading-none",
                    face === choice ? "border-primary ring-1 ring-primary" : "border-border hover:border-muted-foreground/40",
                  )}
                >
                  <span aria-hidden>{choice}</span>
                </button>
              ))}
            </div>
            <Input
              data-testid="bot-face-emoji"
              aria-label="Any emoji"
              placeholder="Type or paste an emoji"
              value={emoji}
              onChange={(event) => setEmoji(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyEmoji();
              }}
              onBlur={applyEmoji}
            />
          </TabsContent>

          <TabsContent value="icons" className="flex flex-col gap-3">
            <Input
              data-testid="bot-face-icon-query"
              aria-label="Search icons"
              placeholder="Search icons"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <IconGrid names={searchIcons(query)} face={face} onPick={(name) => onChange(ICON_FACE_PREFIX + name)} />
          </TabsContent>

          <TabsContent value="image" className="flex flex-col gap-2">
            <Button variant="outline" data-testid="bot-face-upload" onClick={() => void upload()}>
              Upload image
            </Button>
            <p className="text-xs text-muted-foreground">PNG, JPEG or SVG, 5 MB at most. The app keeps a centered square.</p>
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}

function IconGrid({ names, face, onPick }: { names: IconName[]; face: string; onPick: (name: IconName) => void }) {
  if (names.length === 0) return <p className="py-4 text-center text-sm text-muted-foreground">No icon found</p>;
  return (
    <div className="grid max-h-56 grid-cols-7 gap-1.5 overflow-y-auto p-0.5">
      {names.map((name) => {
        const selected = face === ICON_FACE_PREFIX + name;
        return (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={selected}
            data-testid={`bot-face-icon-${name}`}
            onClick={() => onPick(name)}
            className={cn(cellClass, selected ? "border-primary ring-1 ring-primary" : "border-border hover:border-muted-foreground/40")}
          >
            <DynamicIcon name={name} aria-hidden className="size-4" />
          </button>
        );
      })}
    </div>
  );
}
