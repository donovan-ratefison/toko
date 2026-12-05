// Woodpile of the desktop widget (change desktop-widget, W5, W6): one log for each queued send, up to 5, then "+n".
// The top log can pulse (low fuel), a log can roll into the hearth (a queued send starts), the pile can glow (a drag
// is over the widget). styles.css (toko-widget-) has the animations and the reduced motion rules.
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export const MAX_LOGS = 5;
/** Height of a log in the stack: each log covers the bottom 2 px of the log above it. */
const STEP = 7;

function Log({ className, testId, style }: { className?: string; testId: string; style?: CSSProperties }) {
  // Bark in two browns, and the cut end with a lighter ring at the right, toward the fire. Colors near the hearth of TokoMark.
  return (
    <svg aria-hidden data-testid={testId} viewBox="0 0 30 9" width={30} height={9} className={cn("absolute", className)} style={style}>
      <rect x="0.5" y="0.5" width="27" height="8" rx="2.5" fill="#6e4e2e" />
      <rect x="1.5" y="0.5" width="25" height="3" rx="1.5" fill="#8a6640" />
      <ellipse cx="27" cy="4.5" rx="2.5" ry="4" fill="#d2b17c" />
      <ellipse cx="27" cy="4.5" rx="1.2" ry="2" fill="#a97f4c" />
    </svg>
  );
}

/** count: queued sends. low: the top log pulses; with no queued send, a faded log pulses in its place (feed the fire).
 * glow: a drag is over the widget. rolling: a log rolls into the hearth from the top of the pile; a new
 * value plays the animation again. Null: no roll. */
export function Woodpile({ count, low, glow, rolling }: { count: number; low: boolean; glow: boolean; rolling: number | null }) {
  const shown = Math.min(count, MAX_LOGS);
  // The bottom of slot i, from the bottom of the pile. Every other log sits 3 px to the right.
  const slot = (i: number) => ({ bottom: i * STEP, left: i % 2 === 0 ? 0 : 3 });
  return (
    <div
      data-testid="widget-woodpile"
      data-count={count}
      className={cn("pointer-events-none relative", glow && "toko-widget-glow")}
      style={{ width: 52, height: (MAX_LOGS + 1) * STEP + 2 }}
    >
      {Array.from({ length: shown }, (_, i) => (
        <Log key={i} testId="widget-log" style={slot(i)} className={cn(low && i === shown - 1 && "toko-widget-low")} />
      ))}
      {low && shown === 0 && <Log testId="widget-log-empty" style={slot(0)} className="toko-widget-low opacity-40" />}
      {rolling !== null && (
        <Log key={rolling} testId="widget-log-roll" style={{ ...slot(shown), "--toko-roll-dy": `${shown * STEP - 10}px` } as CSSProperties} className="toko-widget-roll" />
      )}
      {count > MAX_LOGS && (
        <span
          data-testid="widget-woodpile-more"
          className="absolute left-9 rounded bg-background/85 px-1 py-px text-[10px] font-medium leading-none text-foreground"
          style={{ bottom: (shown - 1) * STEP }}
        >
          +{count - MAX_LOGS}
        </span>
      )}
    </div>
  );
}
