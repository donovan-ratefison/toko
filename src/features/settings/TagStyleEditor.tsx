// Editor of one tag in Settings > Tags (change tag-styles, mockup S6): preview, name, reset, color, preset, slots.
import { useId, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useAppStore } from "@/app/store";
import type { Tag, TagStyle } from "@/domain/types";
import { TAG_COLORS } from "@/domain/tags";
import { TAG_STYLE_PRESETS } from "@/domain/tag-style";
import { cn } from "@/lib/utils";
import { TagStylePreview } from "@/features/common/TagStylePreview";
import { TAG_DOT_CLASS } from "@/features/common/tag-colors";
import { Button } from "@/ui/button";
import { Input } from "@/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/ui/select";
import { TagStyleSlots } from "./tag-style-slots";

const PRESET_GROUPS = [
  { group: "nature", label: "Nature" },
  { group: "state", label: "State and signal" },
] as const;

/** The dot grid of the canvas, under the preview. */
const DOT_GRID = { backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)", backgroundSize: "20px 20px" };

/** Rename on blur or Enter, Escape puts the name back. A duplicate name shows the toast of renameTag. */
function NameField({ tag }: { tag: Tag }) {
  const renameTag = useAppStore((s) => s.renameTag);
  const [draft, setDraft] = useState(tag.name);
  const [shownName, setShownName] = useState(tag.name);
  // Enter then blur before the rename ends: the second call must not rename again.
  const submitting = useRef(false);
  const id = useId();

  // A new name from the store (rename, undo): show it. The field stays mounted, so it keeps the focus.
  if (shownName !== tag.name) {
    setShownName(tag.name);
    setDraft(tag.name);
  }

  const submit = async () => {
    if (submitting.current) return;
    const name = draft.trim();
    if (name === "" || name === tag.name) {
      setDraft(tag.name);
      return;
    }
    submitting.current = true;
    try {
      await renameTag(tag.id, name);
    } finally {
      submitting.current = false;
    }
    // A refused name: show the current name again.
    setDraft(useAppStore.getState().tags.find((candidate) => candidate.id === tag.id)?.name ?? tag.name);
  };

  return (
    <div>
      <label htmlFor={id} className="text-[13px] font-medium">Name</label>
      <Input
        id={id}
        data-testid="tag-name-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void submit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") void submit();
          if (event.key === "Escape") setDraft(tag.name);
        }}
        className="mt-1.5 h-8"
      />
    </div>
  );
}

function PresetSelect({ onPick }: { onPick(style: TagStyle): void }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <span id={id} className="text-[13px] font-medium">Start from a preset</span>
      {/* No value: the select always shows the placeholder, a preset is an action, not a state. */}
      <Select
        value=""
        onValueChange={(value) => {
          const preset = TAG_STYLE_PRESETS.find((candidate) => candidate.id === value);
          if (preset !== undefined) onPick(preset.style);
        }}
      >
        <SelectTrigger aria-labelledby={id} size="sm" data-testid="tag-style-preset" className="mt-1.5 w-full">
          <SelectValue placeholder="Choose a preset" />
        </SelectTrigger>
        <SelectContent position="popper">
          {PRESET_GROUPS.map(({ group, label }) => (
            <SelectGroup key={group}>
              <SelectLabel>{label}</SelectLabel>
              {TAG_STYLE_PRESETS.filter((preset) => preset.group === group).map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  {preset.id}
                  <span className="text-muted-foreground">{preset.summary}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ColorField({ tag }: { tag: Tag }) {
  const setTagColor = useAppStore((s) => s.setTagColor);
  const id = useId();
  return (
    <div>
      <p id={id} className="text-[13px] font-medium">Color</p>
      <div role="group" aria-labelledby={id} className="mt-2.5 flex flex-wrap gap-2">
        {TAG_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            data-testid={`tag-color-${color}`}
            aria-label={color.charAt(0).toUpperCase() + color.slice(1)}
            aria-pressed={color === tag.color}
            onClick={() => void setTagColor(tag.id, color)}
            className={cn(
              "size-5 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              TAG_DOT_CLASS[color],
              color === tag.color && "ring-2 ring-ring ring-offset-2 ring-offset-background",
            )}
          />
        ))}
      </div>
    </div>
  );
}

export function TagStyleEditor({ tag }: { tag: Tag }) {
  const setTagStyle = useAppStore((s) => s.setTagStyle);
  const updateTagStyle = useAppStore((s) => s.updateTagStyle);
  const change = (style: TagStyle | null) => void setTagStyle(tag.id, style);

  return (
    <div data-testid="tag-style-editor" className="min-w-0 rounded-lg border border-border">
      {/* The preview stays in view while the slots scroll. */}
      <div className="sticky top-0 z-20 rounded-t-lg border-b border-border bg-background p-4">
        <p className="text-[13px] font-medium">Preview</p>
        <div
          className="mt-2 flex flex-wrap items-start gap-x-10 gap-y-4 rounded-md border border-border bg-canvas px-6 pt-4 pb-6"
          style={DOT_GRID}
        >
          <div>
            <p className="mb-5 text-[11px] text-muted-foreground">Near zoom</p>
            <TagStylePreview name={tag.name} color={tag.color} style={tag.style} zoom="near" size="card" />
          </div>
          <div>
            <p className="mb-5 text-[11px] text-muted-foreground">Far zoom</p>
            <TagStylePreview name={tag.name} color={tag.color} style={tag.style} zoom="far" size="card" />
          </div>
        </div>
      </div>
      <div className="space-y-4 p-4">
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <NameField key={tag.id} tag={tag} />
          <Button
            variant="outline"
            size="sm"
            data-testid="tag-style-reset"
            disabled={tag.style === null}
            onClick={() => change(null)}
          >
            <RotateCcw aria-hidden />
            Reset style
          </Button>
        </div>
        <div className="grid items-end gap-6 sm:grid-cols-[auto_1fr]">
          <ColorField tag={tag} />
          <PresetSelect onPick={change} />
        </div>
        <TagStyleSlots tag={tag} onChange={(patch) => void updateTagStyle(tag.id, patch)} />
      </div>
    </div>
  );
}
