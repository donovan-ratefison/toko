// Label of a link: the text shown in the middle of the string or arrow. An empty label removes it. Undoable.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/ui/dialog";
import { Input } from "@/ui/input";

export function LinkLabelDialog() {
  const linkId = useAppStore((s) => s.editingLinkLabelId);
  const link = useAppStore((s) => s.boardLinks.find((item) => item.id === linkId));
  const close = () => useAppStore.getState().setEditingLinkLabel(null);

  return (
    <Dialog
      open={link !== undefined}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="sm:max-w-[380px]" data-testid="link-label-dialog">
        <DialogHeader>
          <DialogTitle>Link label</DialogTitle>
          <DialogDescription>The text shows in the middle of the link. Leave it empty to remove the label.</DialogDescription>
        </DialogHeader>
        {link !== undefined && (
          // A new form per link: the input starts from the label of that link.
          <LabelForm
            key={link.id}
            initial={link.label}
            onCancel={close}
            onSave={(label) => {
              close();
              void useAppStore.getState().setLinkLabel(link.id, label);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LabelForm({ initial, onSave, onCancel }: { initial: string; onSave(label: string): void; onCancel(): void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(value);
      }}
    >
      <Input
        data-testid="link-label-input"
        aria-label="Link label"
        autoFocus
        maxLength={80}
        placeholder="For example: depends on"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" data-testid="link-label-save">
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
