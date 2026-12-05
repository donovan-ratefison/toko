// A select with a search field (New agent from card, prompt templates of the send confirmation).
// The multiple mode keeps the same popover: a search field, checkboxes on each row and the selected
// values as chips in the trigger (the Shift filters, change shift-planner).
import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Command, CommandInput, CommandItem, CommandList } from "@/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui/popover";

export interface Option {
  value: string;
  label: string;
  /** Second line, muted and cut (change herdr-round-4, H33). */
  detail?: string;
}

/** Label, then the detail on a second line when there is one. */
function OptionText({ option }: { option: Option }) {
  if (option.detail === undefined) return <span className="min-w-0 truncate">{option.label}</span>;
  return (
    <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 text-left">
      <span className="truncate text-[13px] font-medium">{option.label}</span>
      <span className="truncate text-[11px] text-muted-foreground">{option.detail}</span>
    </span>
  );
}

/** A select with a search field, like the tag picker. Enter picks the first match. The trigger has the testId,
 * each row `${testId}-item`. className: extra classes of the trigger. icon: on the left in the trigger.
 * label: the accessible name of the trigger when no Label points to its id. emptyValue: with this value, the
 * trigger shows the label, muted, like a placeholder (the list row keeps its own label). With details, the trigger and the
 * rows have two lines, and the search also matches the details.
 * multiple: the rows toggle a checkbox and the popover stays open, the selected values show as chips in
 * the trigger (two then « +N »), `values` empty means everything. */
export function SearchSelect({
  id,
  testId,
  value,
  options,
  placeholder,
  onChange,
  className,
  icon,
  label,
  emptyValue,
  multiple,
  values,
  onValuesChange,
}: {
  id: string;
  testId: string;
  value?: string;
  options: Option[];
  placeholder: string;
  onChange?(value: string): void;
  className?: string;
  icon?: ReactNode;
  label?: string;
  emptyValue?: string;
  multiple?: boolean;
  values?: string[];
  onValuesChange?(values: string[]): void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const matches = options.filter((option) => `${option.label}\n${option.detail ?? ""}`.toLowerCase().includes(query));
  const twoLines = options.some((option) => option.detail !== undefined);
  const single = value ?? "";
  const selected = options.find((option) => option.value === single) ?? { value: single, label: single };
  const picked = values ?? [];
  const setOpenAndReset = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };
  const toggle = (optionValue: string): void => {
    onValuesChange?.(picked.includes(optionValue) ? picked.filter((item) => item !== optionValue) : [...picked, optionValue]);
  };
  return (
    // Modal: the list scrolls with the wheel inside the dialog.
    <Popover modal open={open} onOpenChange={setOpenAndReset}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          data-testid={testId}
          className={cn(
            "flex w-full min-w-0 items-center justify-between gap-2 whitespace-nowrap rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-muted-foreground/50 focus-visible:ring-[3px] focus-visible:ring-muted-foreground/15 dark:bg-input/30 dark:hover:bg-input/50",
            // Two lines: the same height with or without a detail, so side by side triggers line up.
            twoLines ? "min-h-11 py-1.5" : "h-8",
            className,
          )}
        >
          {icon}
          {multiple ? (
            picked.length === 0 ? (
              <span className="min-w-0 flex-1 truncate text-left text-muted-foreground">{label ?? placeholder}</span>
            ) : (
              <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-left">
                {picked.slice(0, 2).map((item) => (
                  <span key={item} className="inline-flex min-w-0 items-center rounded border border-border bg-muted px-1 text-[11px]" data-testid={`${testId}-chip`}>
                    <span className="truncate">{options.find((option) => option.value === item)?.label ?? item}</span>
                  </span>
                ))}
                {picked.length > 2 && <span className="shrink-0 text-[10.5px] text-muted-foreground">+{picked.length - 2}</span>}
              </span>
            )
          ) : single === emptyValue && label !== undefined ? (
            <span className="min-w-0 flex-1 truncate text-left text-muted-foreground">{label}</span>
          ) : (
            <OptionText option={selected} />
          )}
          <ChevronDown aria-hidden className="ml-auto size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn("w-(--radix-popover-trigger-width) p-0", twoLines ? "min-w-72" : "min-w-56")}>
        <Command shouldFilter={false} defaultValue={single}>
          <CommandInput value={search} onValueChange={setSearch} placeholder={placeholder} data-testid={`${testId}-search`} />
          <CommandList className="max-h-60">
            {multiple && picked.length > 0 && (
              <CommandItem
                value="toko-clear"
                data-testid={`${testId}-clear`}
                onSelect={() => onValuesChange?.([])}
              >
                <span className="text-muted-foreground">Tout afficher</span>
              </CommandItem>
            )}
            {matches.map((option) => {
              const checked = picked.includes(option.value);
              return (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  data-testid={`${testId}-item`}
                  data-checked={multiple ? checked : undefined}
                  onSelect={() => {
                    if (multiple) {
                      toggle(option.value);
                      return;
                    }
                    onChange?.(option.value);
                    setOpenAndReset(false);
                  }}
                >
                  {multiple && (
                    <span
                      aria-hidden
                      className={cn(
                        "flex size-3.5 shrink-0 items-center justify-center rounded-[4px] border border-input",
                        checked && "border-primary bg-primary text-primary-foreground",
                      )}
                    >
                      {checked && <Check className="size-3" />}
                    </span>
                  )}
                  <OptionText option={option} />
                  {!multiple && option.value === single && <Check aria-hidden className="ml-auto size-4" />}
                </CommandItem>
              );
            })}
            {matches.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">No match</p>}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
