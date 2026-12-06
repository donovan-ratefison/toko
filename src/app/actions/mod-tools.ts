// Mod tools (change view-mods, phase 4): build or change a mod with an agent, send a mod to another computer, and
// the mod inbox that receives the mods of the other computers.
import type { StoreContext } from "@/app/context";
import { errorText, guard, reload } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { createFollowUp } from "@/app/actions/threads";
import { newId } from "@/domain/ids";
import type { ModInfo } from "@/domain/mods";
import { defaultAgent } from "@/herdr/default-agent";
import { toBase64 } from "@/herdr/reply-file";
import { hostLabel, hostTarget } from "@/herdr/view";

/** The mod inbox under the home folder of each computer (Rust MOD_INBOX_DIR under ~/.cache/toko/herdr). */
export const MOD_INBOX_DIR = ".cache/toko/herdr/mod-inbox";

/** A mod id from a name: lower case, a-z 0-9 and "-". A taken id gets "-2", "-3"... Empty name: "mod". */
export function modIdOf(name: string, taken: readonly string[]): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    // 56 characters: the id stays under the 64 of Rust with a "-<n>" suffix.
    .slice(0, 56)
    .replace(/^-+|-+$/g, "");
  const base = slug === "" ? "mod" : slug;
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** The card text that asks an agent to build the mod (goal) or to change it (change). agentView: the mod starts from
 * the Agent view template. */
export function modPrompt(folder: string, kind: string, ask: { goal: string; agentView?: boolean } | { change: string }): string {
  const [first, line] = "goal" in ask ? ["Build a Toko mod.", `Goal: ${ask.goal}`] : ["Change this Toko mod.", `Change: ${ask.change}`];
  const start = "goal" in ask && ask.agentView === true ? "Start from the Agent view template: it already lists the agents and opens the chat. " : "";
  return `${first}

Folder: ${folder}
Kind: ${kind}
${line}

Read AGENTS.md in this folder first. ${start}Edit only the files of this folder. Toko reloads the mod each time you save a file. Use only the actions and events of AGENTS.md. Put each library you need as a file in the folder (no build step).`;
}

type ModToolKeys =
  | "openBuildMod"
  | "setBuildModOpen"
  | "openModLink"
  | "closeModLink"
  | "buildModWithAgent"
  | "askAgentAboutMod"
  | "sendModToHost"
  | "checkModInbox";

export function createModToolActions(ctx: StoreContext): Pick<AppState, ModToolKeys> {
  /** A card with the text, then the send dialog of the card on the default agent. When the default agent has a listed
   * conversation (the newest that is not archived, on a board), the card is a follow-up of it: right of its newest
   * card with a "follow-up" arrow, on its board. Else the card goes in the Inbox. The board of the card shows: the send
   * then puts the reply card next to the card.
   * ponytail: when the user picks another agent in the dialog, the arrow still goes to the old conversation. */
  async function askAgent(text: string): Promise<void> {
    const id = newId();
    // A new card has no send: defaultAgent gives the recent agents, then the first live agent.
    const target = defaultAgent(ctx.get(), id);
    const live = new Set(ctx.get().boards.map((board) => board.id));
    const thread =
      target === null
        ? undefined
        : (await ctx.get().loadThreads()).threads.find(
            (item) => !item.archived && item.agent?.hostId === target.hostId && item.agent.paneId === target.paneId && item.boardId !== null && live.has(item.boardId),
          );
    // Without a conversation (boardId null): a free place of the Inbox, no arrow.
    const boardId = await createFollowUp(ctx, id, thread?.leafCardId ?? id, thread?.boardId ?? null, text, []);
    await reload(ctx);
    await ctx.get().switchBoard(boardId);
    if (target === null) notify("No agent available. The card is in the Inbox.");
    else ctx.get().requestSendToPane(id, target.hostId, target.paneId, { confirm: true });
  }

  async function buildModWithAgent(fields: Parameters<AppState["buildModWithAgent"]>[0]): Promise<void> {
    const listing = await ctx.platform.mods.list();
    const id = modIdOf(fields.name, listing.mods.map((mod) => mod.id));
    // The Agent view template is a view: another kind starts from the blank template.
    const agentView = fields.start === "agent-view" && fields.kind === "view";
    await ctx.platform.mods.install(agentView ? "template-agents" : "template", id, fields.name.trim(), fields.kind);
    ctx.set({ modsRevision: ctx.get().modsRevision + 1 });
    // No confirm: the user chose the template in the dialog. The blank template asks for read only, the Agent view
    // template for read and write (Terminate agent).
    await ctx.get().turnModOn(id);
    await askAgent(modPrompt(`${listing.dir}/${id}`, fields.kind, { goal: fields.goal.trim(), agentView }));
  }

  async function askAgentAboutMod(mod: ModInfo, change: string): Promise<void> {
    const { dir } = await ctx.platform.mods.list();
    await askAgent(modPrompt(`${dir}/${mod.id}`, mod.kind, { change: change.trim() }));
  }

  async function sendModToHost(mod: ModInfo, hostId: string): Promise<void> {
    await guard(ctx, async () => {
      const settings = ctx.get().settings.herdr;
      const target = hostTarget(hostId, settings, null, null);
      if (target === null) throw new Error("This SSH host is no longer in Settings > Herdr.");
      const bundle = await ctx.platform.mods.pack(mod.id);
      await ctx.platform.herdr.writeFile(target, `${MOD_INBOX_DIR}/${mod.id}.json`, toBase64(bundle));
      notify(`Mod ${mod.name} sent to ${hostLabel(hostId, settings)}`);
    });
  }

  async function checkModInbox(): Promise<void> {
    let bundles: string[];
    try {
      bundles = await ctx.platform.mods.inboxTake();
    } catch (error) {
      // The check runs every INBOX_POLL_MS: a toast on each failure would flood the screen.
      console.error("mod inbox check failed", error);
      return;
    }
    for (const bundle of bundles) {
      try {
        const mod = await ctx.platform.mods.unpack(bundle, false);
        notify(
          ctx.get().settings.features.mods
            ? `Mod ${mod.name} received. Turn it on in Settings > Mods.`
            : `Mod ${mod.name} received. Turn on Mods in Settings > Features, then turn the mod on in Settings > Mods.`,
        );
      } catch (error) {
        notify(`Can't receive a mod: ${errorText(error)}`);
      }
    }
    if (bundles.length > 0) ctx.set({ modsRevision: ctx.get().modsRevision + 1 });
  }

  return {
    openBuildMod: () => {
      ctx.set({ settingsSection: "mods", buildModOpen: true });
      ctx.get().setView("settings");
    },
    setBuildModOpen: (open) => ctx.set({ buildModOpen: open }),
    openModLink: (id) => {
      ctx.set({ settingsSection: "mods", modLink: id });
      ctx.get().setView("settings");
    },
    closeModLink: () => ctx.set({ modLink: null }),
    buildModWithAgent,
    askAgentAboutMod,
    sendModToHost,
    checkModInbox,
  };
}
