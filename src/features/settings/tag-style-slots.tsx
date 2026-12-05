// The five slots of a tag style as radio tiles (change tag-styles, mockup S6). Each tile shows the slot value alone.
import { useId, useRef, type KeyboardEvent } from "react";
import type { Tag, TagIcon, TagStyle } from "@/domain/types";
import { EMPTY_TAG_STYLE } from "@/domain/tag-style";
import { cn } from "@/lib/utils";
import { TagStylePreview } from "@/features/common/TagStylePreview";
import { TAG_ICONS, TagIconGlyph } from "@/features/common/tag-icons";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { Switch } from "@/ui/switch";

type SlotKey = "silhouette" | "outline" | "mark" | "surface" | "presence";

interface Slot {
  key: SlotKey;
  label: string;
  /** The first choice is the empty value (null). */
  choices: readonly (readonly [TagStyle[SlotKey], string])[];
}

const SLOTS: readonly Slot[] = [
  {
    key: "silhouette",
    label: "Silhouette",
    choices: [[null, "Standard"], ["note", "Note"], ["bubble-left", "Bubble, left"], ["bubble-right", "Bubble, right"], ["letter", "Letter"], ["ticket", "Ticket"], ["tab", "Tab"]],
  },
  {
    key: "outline",
    label: "Outline",
    choices: [[null, "None"], ["rail", "Left rail"], ["dashed", "Dashed"], ["double", "Double"]],
  },
  {
    key: "mark",
    label: "Mark",
    choices: [[null, "None"], ["stamp", "Stamp"], ["watermark", "Watermark"], ["sticker", "Sticker"], ["badge", "Badge"]],
  },
  {
    key: "surface",
    label: "Surface",
    choices: [[null, "None"], ["tint", "Tint"], ["lined", "Lined"], ["grid", "Grid"], ["hatched", "Hatched"], ["striped", "Striped"]],
  },
  {
    key: "presence",
    label: "Presence",
    choices: [[null, "Normal"], ["faded", "Faded"], ["struck", "Struck title"], ["raised", "Raised"], ["flat", "Flat"]],
  },
];

const NEXT_KEYS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

type Patch = (patch: Partial<TagStyle>) => void;

/** Radio group: the arrow keys move the choice and the focus, like native radio buttons. */
function SlotTiles({ slot, tag, style, onChange }: { slot: Slot; tag: Tag; style: TagStyle; onChange: Patch }) {
  const labelId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const current = Math.max(0, slot.choices.findIndex(([value]) => value === style[slot.key]));
  // Only the changed slot: the store applies it to the stored style, so a quick second change keeps the first.
  const choose = (index: number) => onChange({ [slot.key]: slot.choices[index][0] });

  const onKeyDown = (event: KeyboardEvent) => {
    const step = NEXT_KEYS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const radios = [...(groupRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    // Start from the focused tile: the checked tile can be late while the store reloads.
    const from = radios.indexOf(event.target as HTMLElement);
    const index = ((from < 0 ? current : from) + step + slot.choices.length) % slot.choices.length;
    choose(index);
    radios[index]?.focus();
  };

  return (
    <div className="border-t border-border pt-4">
      <p id={labelId} className="text-[13px] font-medium">{slot.label}</p>
      <div
        ref={groupRef}
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
        className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5"
      >
        {slot.choices.map(([value, label], index) => {
          const checked = index === current;
          return (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              data-testid="tag-style-tile"
              data-slot={slot.key}
              data-value={value ?? "none"}
              onClick={() => choose(index)}
              className={cn(
                "flex flex-col items-center gap-2 rounded-md border bg-background px-1 pt-4 pb-1.5 text-[11px] outline-none focus-visible:ring-2 focus-visible:ring-ring",
                checked ? "border-ring bg-accent font-medium text-foreground" : "border-border text-muted-foreground hover:bg-accent",
              )}
            >
              {/* The mini preview is 43 x 30 px: zoom it to the tile size of the mockup. */}
              <span className="flex h-[52px] items-start justify-center">
                <span className="block" style={{ zoom: 1.6 }}>
                  <TagStylePreview
                    name={tag.name}
                    color={tag.color}
                    style={{ ...EMPTY_TAG_STYLE, icon: style.icon, [slot.key]: value }}
                    zoom="near"
                    size="mini"
                  />
                </span>
              </span>
              {label}
            </button>
          );
        })}
      </div>
      {slot.key === "outline" && <HaloSwitch style={style} onChange={onChange} />}
      {slot.key === "mark" && style.mark !== null && <IconSelect style={style} onChange={onChange} />}
    </div>
  );
}

function HaloSwitch({ style, onChange }: { style: TagStyle; onChange: Patch }) {
  const id = useId();
  return (
    <div className="mt-2.5 flex items-center gap-2 text-[13px]">
      <label htmlFor={id}>Halo</label>
      <Switch
        id={id}
        data-testid="tag-style-halo"
        className="ml-auto"
        checked={style.halo}
        onCheckedChange={(halo) => onChange({ halo })}
      />
    </div>
  );
}

function IconSelect({ style, onChange }: { style: TagStyle; onChange: Patch }) {
  const id = useId();
  return (
    <>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[13px]">
        <span id={id}>Icon</span>
        <Select value={style.icon} onValueChange={(icon) => onChange({ icon: icon as TagIcon })}>
          <SelectTrigger aria-labelledby={id} size="sm" data-testid="tag-style-icon" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(TAG_ICONS) as TagIcon[]).map((icon) => (
              <SelectItem key={icon} value={icon}>
                <TagIconGlyph icon={icon} className="size-3.5" />
                {TAG_ICONS[icon].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {style.mark === "stamp" && <p className="mt-1.5 text-xs text-muted-foreground">The stamp shows the icon and the tag name.</p>}
    </>
  );
}

/** The five slots of the style of this tag. Each change gives only the changed slot. */
export function TagStyleSlots({ tag, onChange }: { tag: Tag; onChange: Patch }) {
  const style = tag.style ?? EMPTY_TAG_STYLE;
  return (
    <>
      {SLOTS.map((slot) => (
        <SlotTiles key={slot.key} slot={slot} tag={tag} style={style} onChange={onChange} />
      ))}
    </>
  );
}
