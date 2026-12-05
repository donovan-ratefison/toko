// One robot face (change library-robots, design 7): emoji, Lucide icon or image in a circle.
// DynamicIcon loads one icon on demand, so the app does not bundle the full icon set.
import { DynamicIcon, iconNames, type IconName } from "lucide-react/dynamic";
import { parseFace } from "@/domain/robot-face";
import { cn } from "@/lib/utils";

const ICON_NAMES = new Set<string>(iconNames);

export function isIconName(name: string): name is IconName {
  return ICON_NAMES.has(name);
}

/** sm: card badge and menu items (text-sm). md: dock, shelf, tooltip and picker (text-lg). */
const SIZES = {
  sm: { box: "size-4 text-sm", icon: 14 },
  md: { box: "size-6 text-lg", icon: 20 },
} as const;

export function RobotFace({ face, size = "md", className }: { face: string; size?: keyof typeof SIZES; className?: string }) {
  const parsed = parseFace(face, isIconName);
  const { box, icon } = SIZES[size];
  return (
    <span aria-hidden className={cn("inline-flex shrink-0 items-center justify-center leading-none", box, className)}>
      {parsed.kind === "emoji" && parsed.text}
      {parsed.kind === "icon" && <DynamicIcon name={parsed.name as IconName} size={icon} />}
      {parsed.kind === "image" && <img src={parsed.src} alt="" className="size-full rounded-full object-cover" />}
    </span>
  );
}
