import { useAppStore } from "@/app/store";
import { CARD_HREF } from "@/domain/library-export";
import { commentSegments } from "./comment-mention";

/** Comment text: plain text, with each card link ([label](#card-<id>)) as a link that opens the card in a floating editor. */
export function CommentBody({ body }: { body: string }) {
  return (
    <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">
      {commentSegments(body).map((segment, index) =>
        "text" in segment ? (
          segment.text
        ) : (
          <a
            key={index}
            href={`${CARD_HREF}${segment.cardId}`}
            className="text-primary underline underline-offset-2"
            onClick={(event) => {
              event.preventDefault();
              useAppStore.getState().openFloating(segment.cardId);
            }}
          >
            {segment.label}
          </a>
        ),
      )}
    </p>
  );
}
