// Fixed toolbar above the card editor (feedback-1, design 5.4).
// onMouseDown preventDefault keeps the editor selection and focus.
import { useEditorState, type Editor } from "@tiptap/react";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  SquareCode,
  Strikethrough,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import { Fragment, useState } from "react";
import { cn } from "@/lib/utils";
import { Popover, PopoverAnchor, PopoverContent } from "@/ui/popover";
import { Separator } from "@/ui/separator";
import { applyLink, LinkInput, removeLink } from "./EditorBubbleMenu";

interface ToolButton {
  label: string;
  testId: string;
  group: number;
  icon: LucideIcon;
  isActive(editor: Editor): boolean;
  run(editor: Editor): void;
}

const BUTTONS: ToolButton[] = [
  {
    label: "Bold",
    testId: "format-bold",
    group: 0,
    icon: Bold,
    isActive: (editor) => editor.isActive("bold"),
    run: (editor) => editor.chain().focus().toggleBold().run(),
  },
  {
    label: "Italic",
    testId: "format-italic",
    group: 0,
    icon: Italic,
    isActive: (editor) => editor.isActive("italic"),
    run: (editor) => editor.chain().focus().toggleItalic().run(),
  },
  {
    label: "Strikethrough",
    testId: "format-strike",
    group: 0,
    icon: Strikethrough,
    isActive: (editor) => editor.isActive("strike"),
    run: (editor) => editor.chain().focus().toggleStrike().run(),
  },
  {
    label: "Inline code",
    testId: "format-code",
    group: 0,
    icon: Code,
    isActive: (editor) => editor.isActive("code"),
    run: (editor) => editor.chain().focus().toggleCode().run(),
  },
  {
    label: "Heading 1",
    testId: "format-h1",
    group: 1,
    icon: Heading1,
    isActive: (editor) => editor.isActive("heading", { level: 1 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    label: "Heading 2",
    testId: "format-h2",
    group: 1,
    icon: Heading2,
    isActive: (editor) => editor.isActive("heading", { level: 2 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    label: "Heading 3",
    testId: "format-h3",
    group: 1,
    icon: Heading3,
    isActive: (editor) => editor.isActive("heading", { level: 3 }),
    run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    label: "Bullet list",
    testId: "format-bullet-list",
    group: 2,
    icon: List,
    isActive: (editor) => editor.isActive("bulletList"),
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    label: "Numbered list",
    testId: "format-ordered-list",
    group: 2,
    icon: ListOrdered,
    isActive: (editor) => editor.isActive("orderedList"),
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    label: "Task list",
    testId: "format-task-list",
    group: 2,
    icon: ListChecks,
    isActive: (editor) => editor.isActive("taskList"),
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    label: "Quote",
    testId: "format-quote",
    group: 2,
    icon: Quote,
    isActive: (editor) => editor.isActive("blockquote"),
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    label: "Code block",
    testId: "format-code-block",
    group: 2,
    icon: SquareCode,
    isActive: (editor) => editor.isActive("codeBlock"),
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
];

const BUTTON_CLASS =
  "flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

function ToolbarButton({ editor, button }: { editor: Editor; button: ToolButton }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) => button.isActive(current),
  });
  const Icon = button.icon;
  return (
    <button
      type="button"
      aria-label={button.label}
      aria-pressed={active}
      title={button.label}
      data-testid={button.testId}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => button.run(editor)}
      className={cn(BUTTON_CLASS, active && "bg-accent text-foreground")}
    >
      <Icon aria-hidden className="size-3.5" />
    </button>
  );
}

// Link on the selected text, or Remove link when the cursor is on a link.
// Without a selection there is no text to link: the button is off.
function LinkButton({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      onLink: current.isActive("link"),
      empty: current.state.selection.empty,
    }),
  });
  const label = state.onLink ? "Remove link" : "Link";
  const Icon = state.onLink ? Unlink : Link2;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={state.onLink}
          title={label}
          data-testid="format-link"
          disabled={!state.onLink && state.empty}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (state.onLink ? removeLink(editor) : setOpen(true))}
          className={cn(BUTTON_CLASS, state.onLink && "bg-accent text-foreground")}
        >
          <Icon aria-hidden className="size-3.5" />
        </button>
      </PopoverAnchor>
      <PopoverContent align="start" className="w-auto p-1">
        <LinkInput
          onApply={(href) => {
            applyLink(editor, href);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

export function EditorToolbar({ editor }: { editor: Editor }) {
  return (
    <div
      data-testid="editor-toolbar"
      className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 border-b border-border bg-background py-1"
    >
      {BUTTONS.map((button, index) => (
        <Fragment key={button.testId}>
          {index > 0 && button.group !== BUTTONS[index - 1].group && (
            <Separator orientation="vertical" className="mx-1 h-5" />
          )}
          <ToolbarButton editor={editor} button={button} />
        </Fragment>
      ))}
      <Separator orientation="vertical" className="mx-1 h-5" />
      <LinkButton editor={editor} />
    </div>
  );
}
