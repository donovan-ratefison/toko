// Star rating (UI feedback 9): five stars, click to rate, click the same star again to clear.
// Keyboard: the stars are buttons, Tab to reach them, Enter to set.
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export const RATING_MAX = 5;

export function StarRating({
  value,
  onChange,
  size = "md",
  label = "Rating",
}: {
  value: number | null;
  /** Absent: read-only display (library rows). */
  onChange?: (rating: number | null) => void;
  size?: "sm" | "md";
  label?: string;
}) {
  const readOnly = onChange === undefined;
  return (
    <div
      role={readOnly ? "img" : "radiogroup"}
      aria-label={readOnly ? `${label}: ${value ?? 0} of ${RATING_MAX}` : label}
      data-testid="star-rating"
      data-rating={value ?? 0}
      className="flex items-center gap-0.5"
    >
      {Array.from({ length: RATING_MAX }, (_, index) => index + 1).map((star) => {
        const filled = value !== null && star <= value;
        const icon = (
          <Star
            aria-hidden
            className={cn(
              size === "sm" ? "size-3" : "size-4",
              filled ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40",
            )}
          />
        );
        if (readOnly) return <span key={star}>{icon}</span>;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`Rate ${star} of ${RATING_MAX}`}
            title={star === value ? "Clear rating" : `Rate ${star} of ${RATING_MAX}`}
            data-testid={`star-${star}`}
            className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onChange(star === value ? null : star)}
          >
            {icon}
          </button>
        );
      })}
    </div>
  );
}
