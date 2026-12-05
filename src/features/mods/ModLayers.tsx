// The mods that are not a view (change view-mods, phase 4): the skin link, the overlay over the main area and the
// frame in a card body. Each one reloads on a new stamp of its files.
import { useEffect, useState } from "react";
import { modEntryUrl, type ModInfo } from "@/domain/mods";
import { ModFrame } from "./ModFrame";
import { useModStamp } from "./use-mod-stamp";

const onWindows = () => navigator.userAgent.includes("Windows");

/** A skin: a stylesheet link in document.head while the component is mounted. */
export function ModSkin({ mod }: { mod: ModInfo }) {
  const [stamp, setStamp] = useState(0);
  useModStamp(mod.id, setStamp);
  useEffect(() => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.dataset.mod = mod.id;
    link.href = `${modEntryUrl(mod.id, mod.entry, onWindows())}?v=${stamp}`;
    document.head.append(link);
    return () => link.remove();
  }, [mod.id, mod.entry, stamp]);
  return null;
}

/** A frame that reloads on a new stamp. A frame that stops answering goes away until the next reload. */
function ReloadingFrame({ mod, cardId, className, interactive }: { mod: ModInfo; cardId?: string; className: string; interactive: boolean }) {
  const [loads, setLoads] = useState(0);
  const [stopped, setStopped] = useState(false);
  useModStamp(mod.id, () => {
    setLoads((value) => value + 1);
    setStopped(false);
  });
  if (stopped) return null;
  return <ModFrame key={loads} mod={mod} cardId={cardId} className={className} interactive={interactive} onStop={() => setStopped(true)} />;
}

/** An overlay: over the main area, transparent, the pointer goes through. Under the dialogs (z-50). */
export function ModOverlay({ mod }: { mod: ModInfo }) {
  return <ReloadingFrame mod={mod} interactive={false} className="absolute inset-0 z-40 size-full border-0 bg-transparent" />;
}

/** A card mod in the body of a card: fixed height. The pointer goes through unless the card is selected. */
export function CardModFrame({ mod, cardId, selected }: { mod: ModInfo; cardId: string; selected: boolean }) {
  return (
    <ReloadingFrame
      mod={mod}
      cardId={cardId}
      interactive={selected}
      className="nodrag nowheel mt-1.5 block h-32 w-full rounded-md border-0 bg-transparent"
    />
  );
}
