// Send cards to another computer (change card-transfer, design 3): a cards file written over SSH to the inbox of an
// SSH host of Settings > Herdr, an outbox for the unreachable hosts, and the export of a cards file.
import type { StoreContext } from "@/app/context";
import { errorText, guard } from "@/app/context";
import { notify } from "@/app/notify";
import type { AppState } from "@/app/state";
import { CARD_INBOX_DIR, OUTBOX_SETTING, cardsExportData, type CardsFile, type PendingSend } from "@/domain/card-transfer";
import { HerdrTransportError } from "@/domain/herdr";
import { newId, nowIso } from "@/domain/ids";
import { exportFileName } from "@/domain/transfer";
import { toBase64 } from "@/herdr/reply-file";
import { hostLabel, hostTarget } from "@/herdr/view";

/** The transport errors of a host that does not answer: ssh failed or did not finish. */
const UNREACHABLE = new Set(["write-failed", "timeout"]);

const cardsText = (count: number) => (count === 1 ? "Card" : `${count} cards`);

function pendingOf(text: string | null): PendingSend[] {
  if (text === null) return [];
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingSend =>
        typeof item === "object" && item !== null && typeof item.id === "string" && typeof item.hostId === "string" && Array.isArray(item.cardIds),
    );
  } catch {
    return [];
  }
}

export function createCardSendActions(ctx: StoreContext): Pick<AppState, "sendCards" | "retryCardOutbox" | "exportCards"> {
  let retrying = false;
  // The outbox changes one at a time: a send and a retry can run together.
  let outboxChain: Promise<unknown> = Promise.resolve();

  function updateOutbox(change: (items: PendingSend[]) => PendingSend[]): Promise<void> {
    const run = outboxChain.then(async () => {
      const settings = ctx.get().repos?.appSettings;
      if (settings === undefined) return;
      await settings.set(OUTBOX_SETTING, JSON.stringify(change(pendingOf(await settings.get(OUTBOX_SETTING)))));
    });
    outboxChain = run.catch(() => undefined);
    return run;
  }

  async function cardsFile(cardIds: string[]): Promise<CardsFile | null> {
    const repos = ctx.get().repos;
    if (repos === null) return null;
    return cardsExportData(await repos.transfer.exportAll(), cardIds, await ctx.platform.cardInbox.hostname());
  }

  /** Writes the file to the inbox of the host. Rejects with the error of the transport. */
  async function write(hostId: string, file: CardsFile): Promise<void> {
    const target = hostTarget(hostId, ctx.get().settings.herdr, null, null);
    if (target === null) throw new Error("This SSH host is no longer in Settings > Herdr.");
    await ctx.platform.herdr.writeFile(target, `${CARD_INBOX_DIR}/${newId()}.json`, toBase64(JSON.stringify(file)));
  }

  const label = (hostId: string) => hostLabel(hostId, ctx.get().settings.herdr);

  async function sendCards(cardIds: string[], hostId: string): Promise<void> {
    await guard(ctx, async () => {
      const file = await cardsFile(cardIds);
      if (file === null || file.cards.length === 0) return;
      const count = file.cards.length;
      try {
        await write(hostId, file);
      } catch (error) {
        if (!(error instanceof HerdrTransportError) || !UNREACHABLE.has(error.kind)) throw error;
        const queued: PendingSend = { id: newId(), hostId, cardIds: file.cards.map((card) => card.id), queuedAt: nowIso() };
        await updateOutbox((items) => [...items, queued]);
        notify(`${label(hostId)} is not reachable. Toko sends the ${count === 1 ? "card" : `${count} cards`} when it is back.`);
        return;
      }
      notify(`${cardsText(count)} sent to ${label(hostId)}`);
    });
  }

  async function retryCardOutbox(): Promise<void> {
    const repos = ctx.get().repos;
    if (retrying || repos === null) return;
    retrying = true;
    try {
      // A host that failed once in this run is not tried again: each try can wait for the ssh timeout.
      const failed = new Set<string>();
      for (const entry of pendingOf(await repos.appSettings.get(OUTBOX_SETTING))) {
        if (failed.has(entry.hostId)) continue;
        const file = hostTarget(entry.hostId, ctx.get().settings.herdr, null, null) === null ? null : await cardsFile(entry.cardIds);
        if (file === null || file.cards.length === 0) {
          await updateOutbox((items) => items.filter((item) => item.id !== entry.id));
          continue;
        }
        try {
          await write(entry.hostId, file);
        } catch (error) {
          failed.add(entry.hostId);
          console.warn(`Card outbox: ${entry.hostId} failed: ${errorText(error)}`);
          continue;
        }
        await updateOutbox((items) => items.filter((item) => item.id !== entry.id));
        notify(`${cardsText(file.cards.length)} sent to ${label(entry.hostId)}`);
      }
    } catch (error) {
      // The retry runs every minute: a toast on each failure would flood the screen.
      console.error("card outbox retry failed", error);
    } finally {
      retrying = false;
    }
  }

  async function exportCards(cardIds: string[]): Promise<void> {
    await guard(ctx, async () => {
      const file = await cardsFile(cardIds);
      if (file === null || file.cards.length === 0) return;
      const saved = await ctx.platform.saveTextFile({
        defaultName: exportFileName(new Date()).replace("toko-export-", "toko-cards-"),
        content: JSON.stringify(file, null, 2),
        filterName: "JSON",
        extension: "json",
      });
      if (saved) notify("Cards exported");
    });
  }

  return { sendCards, retryCardOutbox, exportCards };
}
