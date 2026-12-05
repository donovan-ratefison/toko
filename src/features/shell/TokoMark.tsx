// Stone mark of the Toko logo (brand kit): three stones and the hearth between them, with its own palette.
// The stones are inline (not an img) so the hearth sits between the back stone and the two front stones.
// The fire state class and data-flames sit on the svg: styles.css (toko-fire) grows, flickers and hides the flames.
// Used by the top bar logo (TokoLogo) and the desktop widget (WidgetView).
import { useId } from "react";
import { cn } from "@/lib/utils";

export type Fire = "out" | "lit" | "dying";
const FIRE_CLASS: Record<Fire, string> = { out: "", lit: "toko-fire-lit", dying: "toko-fire-dying" };

interface TokoMarkProps {
  fire: Fire;
  /** Flames that show: 1 is the big center flame, 2 adds the right small flame, 3 adds the left one. */
  flames?: 1 | 2 | 3;
  width: number;
  height: number;
  className?: string;
}

export function TokoMark({ fire, flames = 3, width, height, className }: TokoMarkProps) {
  // The mark can show several times (top bar, About, widget): each copy needs its own gradient id. Only letters and digits.
  const glowId = `toko-glow-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <svg
      aria-hidden
      viewBox="0 0 129 63"
      width={width}
      height={height}
      overflow="visible"
      data-flames={flames}
      className={cn("shrink-0", FIRE_CLASS[fire], className)}
    >
      <defs>
        <radialGradient id={glowId}>
          <stop offset="0" stopColor="#f5a54a" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="#f5a54a" stopOpacity="0.18" />
          <stop offset="1" stopColor="#f5a54a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path fill="#494331" opacity="0.1" d="m60.544,33.611c-11.046,0-23.194,6.974-23.194,8.189c0,0.581,1.44,3.029,4.152,5.424c-15.164,0.686-40.072,3.1-39.072,7.188c0.341,1.395,9.625,7.923,21.499,7.923c11.874,0,33.816-3.367,35.228-3.629c3.337-0.618,5.953-0.129,7.949-0.777c7.116,0.94,14.612,1.671,19.094,1.671c5.535,0,29.326-0.259,30.599-0.578c1.522-0.382,7.777-9.799,12.089-13.725c-3.1-3.671-10.955-8.639-10.955-8.639c-16.687-1.578-24.612-0.489-32.864-0.712c-1.215-0.033-13.479-2.333-24.525-2.333z" />
      <g transform="translate(-36.867118,-81.151589)">
        <g strokeLinejoin="round" strokeLinecap="round" transform="matrix(0.25524501,0,0,0.14420528,-46.151121,74.229734)">
          <path d="m 510,55 70,-7 45,47 9,105 -12,95 -57,35 -70,-4 -23,-56 -6,-140 z" fill="#8e8471" />
          <polygon points="495,326 472,270 480,215 525,250" fill="#7e7562" />
          <polygon points="565,330 495,326 505,300 540,302" fill="#494331" />
          <path d="M 625,95 547.09775,163.59355 484.95205,98.304021 510,55 580,48 Z" fill="#a49a83" />
          <polygon points="592,142 555,140 580,48 625,95" fill="#b0a58d" />
          <path transform="translate(0.06859075,-0.16297938)" d="M 545,165 571.4622,142.83682 625,95 l 9,105 -12,95 -57,35 z" fill="#5b5341" />
        </g>
        {/* Hearth between the back stone and the two front stones: an ember, and the fire with its glow. Mark units. */}
        <g transform="translate(36.867118,81.151589)">
          <polygon points="50,51 53,47.5 57,46.5 61,48 63,51" fill="#a5432a" />
          <polygon points="54,51 56,48.5 59,49 60,51" fill="#d9793a" />
          <g className="toko-fire">
            <ellipse className="toko-glow" cx="56" cy="34" rx="26" ry="20" fill={`url(#${glowId})`} />
            <g className="toko-flame">
              <polygon points="46,50 46,42 48,34 51,42 51,50" fill="#b8502b" />
            </g>
            <g className="toko-flame">
              <polygon points="61,50 62,40 66,30 67,42 66,50" fill="#c4602f" />
              <polygon points="61,50 62,40 66,30 64,50" fill="#df8a3e" />
            </g>
            <g className="toko-flame">
              <polygon points="48,50 49,38 53,26 56,12 59,24 63,34 65,50" fill="#c4602f" />
              <polygon points="48,50 49,38 53,26 56,12 56,50" fill="#df8a3e" />
              <polygon points="52,50 53,40 56,30 58,40 60,50" fill="#f0c06a" />
              <polygon points="53,50 54,42 56,34 56,50" fill="#f7dc9a" />
            </g>
          </g>
        </g>
        <g strokeLinejoin="round" strokeLinecap="round" transform="matrix(0.26458333,0,0,0.1454831,17.023369,92.396165)">
          <path d="m 110,60 80,-15 40,45 10,190 -40,50 -80,2 L 85,295 75,140 Z" fill="#8e8471" />
          <polygon points="135,240 120,332 85,295 90,210" fill="#7e7562" />
          <polygon points="110,60 190,45 230,90 170,130 105,105" fill="#a49a83" />
          <polygon points="230,90 196,140 170,130 190,45" fill="#b0a58d" />
          <path d="M 200,330 196.03809,140.25074 230,90 240,280 Z" fill="#5b5341" />
          <path d="M 106.73015,103.96057 170,130 l 26,10" fill="none" stroke="#b3a88f" strokeWidth="2.5" />
        </g>
        <g strokeLinejoin="round" strokeLinecap="round" transform="matrix(0.24520931,0,0,0.1461602,35.787098,88.616602)">
          <path d="m 330,68 62,-18 36,38 8,92 -8,120 -58,32 -65,-4 -23,-58 -6,-120 z" fill="#8e8471" />
          <polygon points="288,210 330,245 305,328 282,270" fill="#7e7562" />
          <path d="M 428,88 368,128 307.46808,102.61587 330,68 392,50 Z" fill="#a49a83" />
          <polygon points="428,88 398,138 368,128 392,50" fill="#b0a58d" />
          <path transform="matrix(0.90644596,0,0,0.9402087,30.023651,8.7693901)" d="m 358.48963,163.17993 -84.74125,-15.98306 30.77096,-45.68119 79.13213,32.77977 z" fill="#a49a83" />
          <polygon transform="translate(0.3917371,0.24304237)" points="428,88 436,180 428,300 370,332 350,165" fill="#5b5341" />
        </g>
        {/* Heat in front of the stones: a soft light on their faces and sparks that fly up. */}
        <g transform="translate(36.867118,81.151589)" className="toko-heat">
          <ellipse className="toko-light" cx="56" cy="36" rx="36" ry="26" fill={`url(#${glowId})`} opacity="0.6" />
          <polygon className="toko-spark" points="50.5,22 52,20 53.5,22 52,24" fill="#f7c66a" />
          <polygon className="toko-spark" points="53.5,16 55,14 56.5,16 55,18" fill="#f29a45" />
          <polygon className="toko-spark" points="56.5,21 58,19 59.5,21 58,23" fill="#f7c66a" />
          <polygon className="toko-spark" points="52.5,25 54,23 55.5,25 54,27" fill="#f29a45" />
          <polygon className="toko-spark" points="55.5,19 57,17 58.5,19 57,21" fill="#f7c66a" />
        </g>
      </g>
    </svg>
  );
}
