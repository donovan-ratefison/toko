// Hover preview of a card link "#card-<id>" in any surface (change library-robots, design 5).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppStore } from "@/app/store";
import type { CardDetails } from "@/app/state";
import { bodyWithoutAutoTitle, previewText, STATUS_LABELS } from "@/domain/card";
import { timeLabel } from "@/domain/dates";
import { cardIdFromHref } from "@/domain/library-export";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { StatusDot } from "./StatusDot";
import { TagChip } from "./TagChip";
import { placePreview } from "./place-preview";

const OPEN_DELAY = 350;
// Long enough to cross the gap between the link and the preview.
const CLOSE_DELAY = 300;
const LINK_SELECTOR = 'a[href^="#card-"]';

interface Open {
  link: HTMLAnchorElement;
  cardId: string;
  /** undefined: loading. null: the card no longer exists. */
  details: CardDetails | null | undefined;
}

function linkOf(target: EventTarget | null): HTMLAnchorElement | null {
  return target instanceof Element ? target.closest<HTMLAnchorElement>(LINK_SELECTOR) : null;
}

export function CardLinkPreview() {
  const [open, setOpen] = useState<Open | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // The close of the effect: it also forgets the hovered link, so the same link can open again.
  const closeRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let hovered: HTMLAnchorElement | null = null;
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    // Each opening gets a number: a late answer for an older link is dropped.
    let request = 0;

    function close() {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      hovered = null;
      request += 1;
      setOpen(null);
    }

    closeRef.current = close;

    function show(link: HTMLAnchorElement, cardId: string) {
      const current = ++request;
      setOpen({ link, cardId, details: undefined });
      useAppStore
        .getState()
        .getCardDetails(cardId)
        // An empty createdAt is the placeholder of a missing card.
        .then((details) => (details.summary.card.createdAt === "" ? null : details))
        .catch(() => null)
        .then((details) => {
          if (current === request) setOpen({ link, cardId, details });
        });
    }

    /** True for an event inside the preview: the preview is interactive (select, scroll, open). */
    function inBox(target: EventTarget | null): boolean {
      return target instanceof Node && boxRef.current?.contains(target) === true;
    }

    function onOver(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      if (inBox(event.target)) {
        clearTimeout(closeTimer);
        return;
      }
      const link = linkOf(event.target);
      if (link === null || link === hovered) {
        // Back on the same link before the close delay: keep the preview.
        if (link !== null) clearTimeout(closeTimer);
        return;
      }
      const cardId = cardIdFromHref(link.getAttribute("href") ?? "");
      if (cardId === null) return;
      close();
      hovered = link;
      openTimer = setTimeout(() => show(link, cardId), OPEN_DELAY);
    }

    function onOut(event: PointerEvent) {
      if (hovered === null) return;
      // Leaving the preview for anything but the preview or its link closes it, like leaving the link.
      if (inBox(event.target)) {
        if (inBox(event.relatedTarget) || linkOf(event.relatedTarget) === hovered) return;
        clearTimeout(closeTimer);
        closeTimer = setTimeout(close, CLOSE_DELAY);
        return;
      }
      if (linkOf(event.target) !== hovered) return;
      // Moving to a child of the same link is not a leave.
      if (linkOf(event.relatedTarget) === hovered) return;
      clearTimeout(closeTimer);
      closeTimer = setTimeout(close, CLOSE_DELAY);
    }

    function closeOutside(event: Event) {
      if (!inBox(event.target)) close();
    }

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }

    // The link can leave the DOM (card closed, answer edited): close with it.
    const observer = new MutationObserver(() => {
      if (hovered !== null && !hovered.isConnected) close();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const options = { capture: true, passive: true };
    document.addEventListener("pointerover", onOver, options);
    document.addEventListener("pointerout", onOut, options);
    document.addEventListener("pointerdown", closeOutside, options);
    document.addEventListener("wheel", closeOutside, options);
    document.addEventListener("scroll", closeOutside, options);
    document.addEventListener("keydown", onKey, options);
    return () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      observer.disconnect();
      document.removeEventListener("pointerover", onOver, options);
      document.removeEventListener("pointerout", onOut, options);
      document.removeEventListener("pointerdown", closeOutside, options);
      document.removeEventListener("wheel", closeOutside, options);
      document.removeEventListener("scroll", closeOutside, options);
      document.removeEventListener("keydown", onKey, options);
    };
  }, []);

  // Place the box before paint, for each content change (loading, then loaded).
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (open === null || box === null) return;
    const place = placePreview(
      open.link.getBoundingClientRect(),
      { width: box.offsetWidth, height: box.offsetHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    box.style.left = `${place.left}px`;
    box.style.top = `${place.top}px`;
    box.dataset.side = place.above ? "top" : "bottom";
  }, [open]);

  function openCard(cardId: string) {
    useAppStore.getState().openFloating(cardId);
    closeRef.current();
  }

  if (open === null) return null;
  return createPortal(
    <div
      ref={boxRef}
      role="dialog"
      aria-label="Card preview"
      data-testid="card-link-preview"
      className="fixed left-0 top-0 z-[70] w-80 rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-md animate-in fade-in-0 slide-in-from-top-1 duration-150 data-[side=top]:slide-in-from-bottom-1 motion-reduce:animate-none"
    >
      <PreviewContent details={open.details} onOpen={() => openCard(open.cardId)} />
    </div>,
    document.body,
  );
}

function PreviewContent({ details, onOpen }: { details: CardDetails | null | undefined; onOpen(): void }) {
  const boards = useAppStore((s) => s.boards);
  if (details === undefined) {
    return (
      <div className="space-y-2" aria-label="Loading">
        {["w-1/3", "w-4/5", "w-3/5"].map((width) => (
          <div key={width} className={`h-3 rounded bg-muted animate-pulse motion-reduce:animate-none ${width}`} />
        ))}
      </div>
    );
  }
  if (details === null) return <p className="text-xs text-muted-foreground">This card no longer exists.</p>;

  const { card, tags, boardIds } = details.summary;
  const boardNames = boardIds.flatMap((id) => boards.find((board) => board.id === id)?.name ?? []);
  const body = previewText(bodyWithoutAutoTitle(card), 1000);
  const image = details.images[0];
  return (
    <>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <StatusDot status={card.status} />
        {STATUS_LABELS[card.status]}
        <span className="ml-auto text-[11px]">{timeLabel(card.updatedAt, new Date())}</span>
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="mt-1.5 line-clamp-2 rounded-sm text-left text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        {card.title === "" ? <span className="text-muted-foreground">Untitled</span> : card.title}
      </button>
      {(boardNames.length > 0 || tags.length > 0) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {boardNames.map((name) => (
            <Badge key={name} variant="outline">
              {name}
            </Badge>
          ))}
          {tags.map((tag) => (
            <TagChip key={tag.id} tag={tag} />
          ))}
        </div>
      )}
      {body !== "" && (
        <p className="mt-2 max-h-40 select-text overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{body}</p>
      )}
      {image !== undefined && <img src={image.dataUrl} alt="" className="mt-2 h-24 w-full rounded object-cover" />}
      <div className="mt-2 flex justify-end">
        <Button variant="outline" size="sm" data-testid="card-link-preview-open" onClick={onOpen}>
          Open
        </Button>
      </div>
    </>
  );
}
