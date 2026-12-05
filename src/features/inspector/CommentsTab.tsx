// Comments tab: list, add form and inline edit (design 9.2, PRD O2).
import { Bot, Pencil, Trash2 } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { useAppStore } from "@/app/store";
import { timeLabel } from "@/domain/dates";
import type { Card, Comment } from "@/domain/types";
import { Button } from "@/ui/button";
import { ScrollArea } from "@/ui/scroll-area";
import { Textarea } from "@/ui/textarea";
import { CommentBody } from "./CommentBody";
import { useCommentMention } from "./comment-mention";
import { useCardDetails } from "./use-card-details";

interface CommentsTabProps {
  card: Card;
}

function CommentItem({
  comment,
  now,
  onSave,
  onDelete,
}: {
  comment: Comment;
  now: Date;
  onSave(body: string): void;
  onDelete(): void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const mention = useCommentMention(comment.cardId, setDraft);

  const save = () => {
    if (draft.trim() === "") return;
    onSave(draft);
    setEditing(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention.onKeyDown(event)) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      save();
    }
    if (event.key === "Escape") setEditing(false);
  };

  if (editing) {
    return (
      <div data-testid="comment-item" className="flex flex-col gap-2">
        <Textarea
          autoFocus
          {...mention.textareaProps}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            mention.sync();
          }}
          onKeyDown={onKeyDown}
          aria-label="Edit comment"
          data-testid="comment-edit-input"
          className="min-h-16 text-sm"
        />
        {mention.menu}
        <div className="flex gap-2">
          <Button size="sm" data-testid="comment-edit-save" disabled={draft.trim() === ""} onClick={save}>
            Save
          </Button>
          <Button variant="outline" size="sm" data-testid="comment-edit-cancel" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="comment-item" className="group flex gap-2">
      <div className="min-w-0 flex-1">
        <p className="text-xs">
          {comment.source === "ai" ? (
            <span data-testid="comment-author" className="inline-flex items-center gap-1 align-bottom font-medium">
              <Bot aria-hidden className="size-[1em]" />
              Agent
            </span>
          ) : (
            <span data-testid="comment-author" className="font-medium">
              You
            </span>
          )}{" "}
          <span className="text-muted-foreground">{timeLabel(comment.createdAt, now)}</span>
        </p>
        <CommentBody body={comment.body} />
      </div>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Edit comment"
        data-testid="comment-edit"
        className="hidden group-hover:flex"
        onClick={() => {
          setDraft(comment.body);
          setEditing(true);
        }}
      >
        <Pencil />
      </Button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label="Delete comment"
        data-testid="comment-delete"
        className="hidden group-hover:flex"
        onClick={onDelete}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

export function CommentsTab({ card }: CommentsTabProps) {
  const addComment = useAppStore((s) => s.addComment);
  const editComment = useAppStore((s) => s.editComment);
  const deleteComment = useAppStore((s) => s.deleteComment);
  const details = useCardDetails(card.id);
  const [draft, setDraft] = useState("");
  const mention = useCommentMention(card.id, setDraft);

  const comments = details?.comments ?? [];
  const now = new Date();

  const submit = () => {
    if (draft.trim() === "") return;
    void addComment(card.id, draft);
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention.onKeyDown(event)) return;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-4 py-4">
          {comments.length === 0 && (
            <p className="text-sm text-muted-foreground">No comments yet.</p>
          )}
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              now={now}
              onSave={(body) => void editComment(comment, body)}
              onDelete={() => void deleteComment(comment)}
            />
          ))}
        </div>
      </ScrollArea>
      <div className="flex flex-col gap-2 border-t border-border p-3">
        <Textarea
          data-testid="comment-input"
          placeholder="Add a comment"
          aria-label="Add a comment"
          {...mention.textareaProps}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            mention.sync();
          }}
          onKeyDown={onKeyDown}
          className="min-h-16 text-sm"
        />
        {mention.menu}
        <div>
          <Button
            size="sm"
            data-testid="comment-submit"
            disabled={draft.trim() === ""}
            onClick={submit}
          >
            Comment
          </Button>
        </div>
      </div>
    </div>
  );
}
