// Toko logo of the top bar (brand kit): the stone mark keeps its own palette, the monoline wordmark takes the theme text color.
// The stones and the hearth are the shared TokoMark.
// Explicit sizes keep the kit proportions (mark 129:63, wordmark height 54/74 of the mark): the Linux webview stretched an SVG sized with w-auto.
// The wordmark viewBox keeps only the half stroke (12) around the letters, so the word sits close to the stones.
// On hover, the K and the last O swap places once (styles.css, toko-swap): TOKO reads TOOK, the pronunciation,
// and the two O play eyes that blink and look left and right.
// The fire between the stones lives on its own: each hover makes it grow, then it goes down slowly to the ember.
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { TokoMark, type Fire } from "./TokoMark";

/** Time for the fire to go down to the ember: same value as the .toko-fire transition in styles.css. */
const FIRE_DYING_MS = 25_000;
/** The fire keeps growing for this time after the pointer leaves, so a quick hover still lights it fully. */
const FIRE_LIT_MIN_MS = 800;

/** `scale` enlarges the whole lockup (About section); the top bar uses the default size. */
export function TokoLogo({ scale = 1, testId = "app-logo" }: { scale?: number; testId?: string }) {
  const [swapping, setSwapping] = useState(false);
  const [fire, setFire] = useState<Fire>("out");
  const fireTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(fireTimer.current), []);

  function lightFire(): void {
    clearTimeout(fireTimer.current);
    setFire("lit");
  }

  function letFireDie(): void {
    clearTimeout(fireTimer.current);
    fireTimer.current = setTimeout(() => {
      setFire("dying");
      fireTimer.current = setTimeout(() => setFire("out"), FIRE_DYING_MS);
    }, FIRE_LIT_MIN_MS);
  }

  return (
    <span
      role="img"
      aria-label="Toko"
      data-testid={testId}
      className={cn("flex shrink-0 items-center gap-1 px-1", swapping && "toko-swap")}
      onMouseEnter={() => {
        setSwapping(true);
        lightFire();
      }}
      onMouseLeave={letFireDie}
    >
      <TokoMark fire={fire} width={45 * scale} height={22 * scale} />
      <svg
        aria-hidden
        viewBox="-12 -12 488 126"
        width={62 * scale}
        height={16 * scale}
        overflow="visible"
        className="shrink-0 text-foreground"
        onAnimationEnd={(event) => {
          if (event.animationName === "toko-swap-k") setSwapping(false);
        }}
      >
        <g fill="none" stroke="currentColor" strokeWidth={24} strokeLinecap="round" strokeLinejoin="round">
          <path d="M0,12 H90" />
          <path d="M45,12 V88" />
          <circle className="toko-o1" cx="182" cy="52" r="38" />
          <g className="toko-k">
            <path d="M274,12 V88" />
            <path d="M326,12 L274,64" />
            <path d="M298,40 L334,88" />
          </g>
          <circle className="toko-o" cx="426" cy="52" r="38" />
        </g>
        {/* Pupils of the two O once they sit side by side (x 182 and 426 - 114). */}
        <circle className="toko-pupil" cx="182" cy="52" r="11" fill="currentColor" />
        <circle className="toko-pupil" cx="312" cy="52" r="11" fill="currentColor" />
      </svg>
    </span>
  );
}
