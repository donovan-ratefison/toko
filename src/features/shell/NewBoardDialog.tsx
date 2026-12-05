// New board dialog, opened from the sidebar and the board switcher.
import { useState } from "react";
import { useAppStore } from "@/app/store";
import { Button } from "@/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/ui/dialog";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui/select";
import { useNewBoardOpen, setNewBoardOpen } from "./new-board";

// Mounted only while the dialog is open: the name resets on every open.
function NewBoardForm() {
  const createBoard = useAppStore((s) => s.createBoard);
  const groups = useAppStore((s) => s.boardGroups);
  const currentBoardId = useAppStore((s) => s.board?.id);
  const boards = useAppStore((s) => s.boards);
  // The group of the board the user is in: the default of the picker (UI feedback 7).
  const currentGroupId = boards.find((board) => board.id === currentBoardId)?.groupId ?? null;
  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState<string>(currentGroupId ?? "none");

  const submit = () => {
    const trimmed = name.trim();
    if (trimmed === "") return;
    // The action notifies on error and resolves; close in both cases (also while
    // the store skeleton still rejects).
    void createBoard(trimmed, groupId === "none" ? null : groupId)
      .then(() => setNewBoardOpen(false))
      .catch(() => setNewBoardOpen(false));
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-4"
    >
      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Board name"
        data-testid="new-board-input"
        autoFocus
      />
      {groups.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="new-board-group" className="text-xs text-muted-foreground">
            Group
          </Label>
          <Select value={groupId} onValueChange={setGroupId}>
            <SelectTrigger id="new-board-group" data-testid="new-board-group">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No group</SelectItem>
              {groups.map((group) => (
                <SelectItem key={group.id} value={group.id}>
                  {group.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => setNewBoardOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" data-testid="create-board" disabled={name.trim() === ""}>
          Create board
        </Button>
      </div>
    </form>
  );
}

export function NewBoardDialog() {
  const open = useNewBoardOpen();
  return (
    <Dialog open={open} onOpenChange={setNewBoardOpen}>
      <DialogContent className="sm:max-w-[360px]" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>New board</DialogTitle>
        </DialogHeader>
        <NewBoardForm />
      </DialogContent>
    </Dialog>
  );
}
