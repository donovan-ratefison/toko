// Mods on and off (change view-mods, phase 4): the activeMods setting, the kind rules (one view, one overlay), the
// session flag modsHidden (Ctrl+Shift+M), the switch between the board and the view mod (Ctrl+M) and the windows of the
// window mods.
import { errorText, type StoreContext } from "@/app/context";
import { notify } from "@/app/notify";
import { featureOn } from "@/app/selectors";
import type { AppState } from "@/app/state";
import type { ModInfo, ModsListing } from "@/domain/mods";

type ModActivationActions = Pick<AppState, "refreshMods" | "turnModOn" | "turnModOff" | "setModsHidden" | "toggleModsHidden" | "setModBoardShown" | "toggleModBoard">;

/** Only one mod of these kinds can be on. */
const ONE_ON = new Set(["view", "overlay"]);

export function createModActivationActions(ctx: StoreContext): ModActivationActions {
  async function listing(): Promise<ModsListing | null> {
    try {
      return await ctx.platform.mods.list();
    } catch (error) {
      notify(`Can't read the mods folder: ${errorText(error)}`);
      return null;
    }
  }

  function openWindow(mod: ModInfo): Promise<void> {
    return ctx.platform.modWindows.open(mod).catch((error: unknown) => notify(`Can't open the window of the mod ${mod.name}: ${errorText(error)}`));
  }

  /** modsOn from a listing: the mods of activeMods, in the setting order, without an error. A view mod with an error
   * stays: its page shows the error and its hot reload shows the mod again when mod.json is fixed. */
  function modsOnOf(mods: ModInfo[]): ModInfo[] {
    return ctx
      .get()
      .settings.activeMods.map((id) => mods.find((mod) => mod.id === id))
      .filter((mod): mod is ModInfo => mod !== undefined && (mod.error === null || mod.kind === "view"));
  }

  function setActiveMods(activeMods: string[]): void {
    ctx.get().setSettings({ activeMods });
    // The phone server serves only the mods that are on (Rust also checks phone: true).
    void ctx.platform.mobile.setMods(activeMods).catch(() => undefined);
  }

  return {
    async refreshMods() {
      // Mods feature off (change feature-switches): no mod runs. activeMods stays for the next time.
      if (!featureOn(ctx.get(), "mods")) {
        ctx.set({ modsOn: [] });
        void ctx.platform.mobile.setMods([]).catch(() => undefined);
        await ctx.platform.modWindows.closeAll().catch(() => undefined);
        return;
      }
      const found = await listing();
      if (found === null) return;
      for (const id of ctx.get().settings.activeMods) {
        const mod = found.mods.find((item) => item.id === id);
        if (mod === undefined) notify(`The mod ${id} is not in the mods folder.`);
        else if (mod.error !== null) notify(`The mod ${mod.name} has an error: ${mod.error}`);
      }
      const modsOn = modsOnOf(found.mods);
      ctx.set({ modsOn });
      await Promise.all(modsOn.filter((mod) => mod.kind === "window").map(openWindow));
    },

    async turnModOn(id) {
      const found = await listing();
      if (found === null) return;
      const mod = found.mods.find((item) => item.id === id);
      if (mod === undefined) {
        notify(`The mod ${id} is not in the mods folder.`);
        return;
      }
      if (mod.error !== null) {
        notify(`The mod ${mod.name} has an error: ${mod.error}`);
        return;
      }
      // A view or an overlay turns off the other mod of its kind.
      const off = new Set(ONE_ON.has(mod.kind) ? found.mods.filter((item) => item.kind === mod.kind).map((item) => item.id) : [id]);
      setActiveMods([...ctx.get().settings.activeMods.filter((item) => !off.has(item)), id]);
      ctx.set({ modsOn: modsOnOf(found.mods), modsHidden: false, ...(mod.kind === "view" ? { modBoardShown: false } : {}) });
      if (mod.kind === "window") await openWindow(mod);
    },

    turnModOff(id) {
      setActiveMods(ctx.get().settings.activeMods.filter((item) => item !== id));
      ctx.set({ modsOn: ctx.get().modsOn.filter((mod) => mod.id !== id) });
      void ctx.platform.modWindows.close(id).catch(() => undefined);
    },

    setModsHidden(hidden) {
      ctx.set({ modsHidden: hidden });
    },

    toggleModsHidden() {
      const { settings, view, modsOn, modsHidden } = ctx.get();
      if (settings.activeMods.length === 0) {
        notify("No mod is on. Turn one on in Settings > Mods.");
        return;
      }
      // The view mod shows only on the board: from another view, go to the board with the mods.
      if (view !== "board" && modsOn.some((mod) => mod.kind === "view")) {
        ctx.set({ modsHidden: false, modBoardShown: false });
        ctx.get().setView("board");
        return;
      }
      ctx.set(modsHidden ? { modsHidden: false, modBoardShown: false } : { modsHidden: true });
    },

    setModBoardShown(shown) {
      ctx.set({ modBoardShown: shown });
      if (ctx.get().view !== "board") ctx.get().setView("board");
    },

    toggleModBoard() {
      const { view, modsOn, modsHidden, modBoardShown } = ctx.get();
      if (modsHidden || !modsOn.some((mod) => mod.kind === "view")) {
        notify("No view mod is on. Turn one on in Settings > Mods.");
        return;
      }
      ctx.get().setModBoardShown(view === "board" ? !modBoardShown : false);
    },
  };
}
