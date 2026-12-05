import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Bold, Code, Heading2, Italic, Link2, List, Unlink, type LucideIcon } from "lucide-react";
import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/ui/input";
import type { SlashEditor } from "./slash-items";

interface EditorBubbleMenuProps {
  editor: SlashEditor;
}

interface ActiveState {
  bold: boolean;
  italic: boolean;
  code: boolean;
  link: boolean;
  heading2: boolean;
  bulletList: boolean;
}

interface FormatButton {
  label: string;
  icon: LucideIcon;
  active: boolean;
  run: () => void;
}

const BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground";

// Keep the menu open when the user clicks inside it (input, buttons).
function stopMouseDown(event: MouseEvent<HTMLDivElement>): void {
  event.preventDefault();
}

function formatButtons(
  editor: SlashEditor,
  active: ActiveState,
  openLink: () => void,
): FormatButton[] {
  const chain = () => editor.chain().focus();
  // On a link, the Link button removes it.
  const link: FormatButton = active.link
    ? { label: "Remove link", icon: Unlink, active: true, run: () => removeLink(editor) }
    : { label: "Link", icon: Link2, active: false, run: openLink };
  return [
    { label: "Bold", icon: Bold, active: active.bold, run: () => chain().toggleBold().run() },
    { label: "Italic", icon: Italic, active: active.italic, run: () => chain().toggleItalic().run() },
    { label: "Inline code", icon: Code, active: active.code, run: () => chain().toggleCode().run() },
    link,
    {
      label: "Heading",
      icon: Heading2,
      active: active.heading2,
      run: () => chain().toggleHeading({ level: 2 }).run(),
    },
    {
      label: "Bullet list",
      icon: List,
      active: active.bulletList,
      run: () => chain().toggleBulletList().run(),
    },
  ];
}

function BubbleButton({ button }: { button: FormatButton }) {
  return (
    <button
      type="button"
      aria-label={button.label}
      aria-pressed={button.active}
      onClick={button.run}
      className={cn(BUTTON_CLASS, button.active && "bg-accent text-foreground")}
    >
      <button.icon aria-hidden className="size-3.5" />
    </button>
  );
}

/** Removes the whole link around the cursor, not only the selected part. */
export function removeLink(editor: SlashEditor): void {
  editor.chain().focus().extendMarkRange("link").unsetLink().run();
}

/** Sets the link on the selection; an empty address removes it. */
export function applyLink(editor: SlashEditor, href: string): void {
  if (href === "") editor.chain().focus().unsetLink().run();
  else editor.chain().focus().setLink({ href }).run();
}

export function LinkInput(props: {
  onApply: (href: string) => void;
  onClose: () => void;
}) {
  const [href, setHref] = useState("");

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      props.onApply(href.trim());
    }
    if (event.key === "Escape") props.onClose();
  };

  return (
    <div onMouseDown={stopMouseDown}>
      <Input
        autoFocus
        value={href}
        onChange={(event) => setHref(event.target.value)}
        onKeyDown={onKeyDown}
        onBlur={props.onClose}
        placeholder="Paste a link"
        aria-label="Paste a link"
        className="h-7 w-56 text-xs"
      />
    </div>
  );
}

/** Floating toolbar on text selection (design 9.1, mockup board.html). Only for an editor without the fixed toolbar. */
export function EditorBubbleMenu({ editor }: EditorBubbleMenuProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      heading2: e.isActive("heading", { level: 2 }),
      bulletList: e.isActive("bulletList"),
    }),
  });

  const buttons = formatButtons(editor, active, () => setLinkOpen(true));

  return (
    <BubbleMenu
      editor={editor}
      data-testid="bubble-menu"
      className="z-50 flex flex-col gap-1 rounded-md border border-border bg-popover p-1 shadow-md"
    >
      <div className="flex items-center gap-0.5" onMouseDown={stopMouseDown}>
        {buttons.map((button) => (
          <BubbleButton key={button.label} button={button} />
        ))}
      </div>
      {linkOpen && (
        <LinkInput
          onApply={(href) => {
            applyLink(editor, href);
            setLinkOpen(false);
          }}
          onClose={() => setLinkOpen(false)}
        />
      )}
    </BubbleMenu>
  );
}
