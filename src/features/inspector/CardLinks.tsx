// Links of the card on the current board, both directions: a click selects the linked card and centers it on the canvas.
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useAppStore } from "@/app/store";

export function CardLinks({ cardId }: { cardId: string }) {
  const links = useAppStore((s) => s.boardLinks);
  const cards = useAppStore((s) => s.cards);
  const openCard = useAppStore((s) => s.openCard);
  const own = links.filter((link) => link.fromCardId === cardId || link.toCardId === cardId);
  if (own.length === 0) return null;

  return (
    <div data-testid="card-links" className="mt-4 flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">Links</span>
      <ul className="flex flex-col">
        {own.map((link) => {
          const outgoing = link.fromCardId === cardId;
          const otherId = outgoing ? link.toCardId : link.fromCardId;
          const title = cards[otherId]?.title || "Untitled";
          const Icon = outgoing ? ArrowRight : ArrowLeft;
          return (
            <li key={link.id}>
              <button
                type="button"
                data-testid="card-link"
                data-direction={outgoing ? "to" : "from"}
                title={outgoing ? `Links to ${title}` : `Linked from ${title}`}
                onClick={() => void openCard(otherId)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon aria-label={outgoing ? "Links to" : "Linked from"} className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{title}</span>
                {link.label !== "" && <span className="ml-auto shrink-0 truncate text-xs text-muted-foreground">{link.label}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
