import { expect, it, describe } from "vitest";
import { makeCard, tick, type ContractContext } from "./helpers";

const PAST = "2026-01-01T09:00:00.000Z";
const LATER_PAST = "2026-01-02T09:00:00.000Z";
const FUTURE = "2100-01-01T09:00:00.000Z";

export function describeNotificationsContract(ctx: ContractContext): void {
  describe("notifications (change card-reminder)", () => {
    it("syncReminders creates one notification per due card only", async () => {
      const repos = ctx.getRepos();
      const due = await makeCard(repos, "Due body", "Due card");
      const future = await makeCard(repos, "Future body");
      await makeCard(repos, "No reminder");
      await repos.cards.setReminder(due.id, PAST);
      await repos.cards.setReminder(future.id, FUTURE);
      const now = new Date().toISOString();
      expect(await repos.notifications.syncReminders(now)).toBe(1);
      const items = await repos.notifications.list();
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        cardId: due.id,
        kind: "reminder",
        dueAt: PAST,
        readAt: null,
        createdAt: now,
        cardTitle: "Due card",
      });
    });

    it("syncReminders creates no duplicate, and a new past date creates a second notification", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      await repos.cards.setReminder(card.id, PAST);
      expect(await repos.notifications.syncReminders(new Date().toISOString())).toBe(1);
      tick();
      expect(await repos.notifications.syncReminders(new Date().toISOString())).toBe(0);
      await repos.cards.setReminder(card.id, LATER_PAST);
      tick();
      expect(await repos.notifications.syncReminders(new Date().toISOString())).toBe(1);
      const items = await repos.notifications.list();
      expect(items.map((item) => item.dueAt)).toEqual([LATER_PAST, PAST]);
    });

    it("syncReminders skips an archived card", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      await repos.cards.setReminder(card.id, PAST);
      await repos.cards.setStatus(card.id, "archived");
      expect(await repos.notifications.syncReminders(new Date().toISOString())).toBe(0);
      expect(await repos.notifications.list()).toEqual([]);
    });

    it("markRead marks the given ids only, markAllRead marks the rest, markUnread resets the given id only", async () => {
      const repos = ctx.getRepos();
      const one = await makeCard(repos, "One");
      await repos.cards.setReminder(one.id, PAST);
      await repos.notifications.syncReminders(new Date().toISOString());
      tick();
      const two = await makeCard(repos, "Two");
      await repos.cards.setReminder(two.id, PAST);
      await repos.notifications.syncReminders(new Date().toISOString());
      const [second, first] = await repos.notifications.list();
      tick();
      const readAt = new Date().toISOString();
      await repos.notifications.markRead([first.id, "missing"]);
      let items = await repos.notifications.list();
      expect(items.find((item) => item.id === first.id)?.readAt).toBe(readAt);
      expect(items.find((item) => item.id === second.id)?.readAt).toBeNull();
      await repos.notifications.markRead([]);
      tick();
      await repos.notifications.markAllRead();
      items = await repos.notifications.list();
      expect(items.find((item) => item.id === first.id)?.readAt).toBe(readAt);
      expect(items.every((item) => item.readAt !== null)).toBe(true);
      // markUnread resets readAt of the given id only.
      {
        for (const body of ["One", "Two"]) {
          const card = await makeCard(repos, body);
          await repos.cards.setReminder(card.id, PAST);
          await repos.notifications.syncReminders(new Date().toISOString());
          tick();
        }
        await repos.notifications.markAllRead();
        const [second, first] = await repos.notifications.list();
        await repos.notifications.markUnread([first.id, "missing"]);
        await repos.notifications.markUnread([]);
        const items = await repos.notifications.list();
        expect(items.find((item) => item.id === first.id)?.readAt).toBeNull();
        expect(items.find((item) => item.id === second.id)?.readAt).not.toBeNull();
      }
    });

    it("list sorts newest first", async () => {
      const repos = ctx.getRepos();
      const old = await makeCard(repos, "Old");
      await repos.cards.setReminder(old.id, PAST);
      await repos.notifications.syncReminders(new Date().toISOString());
      tick();
      const recent = await makeCard(repos, "Recent");
      await repos.cards.setReminder(recent.id, PAST);
      await repos.notifications.syncReminders(new Date().toISOString());
      const items = await repos.notifications.list();
      expect(items.map((item) => item.cardId)).toEqual([recent.id, old.id]);
    });

    it("the notification goes with the card delete", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body");
      await repos.cards.setReminder(card.id, PAST);
      await repos.notifications.syncReminders(new Date().toISOString());
      await repos.cards.deleteCard(card.id);
      expect(await repos.notifications.list()).toEqual([]);
    });

    it("addAgent stores an unread agent notification with its send, label, status and error (H37)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body", "Fix the drag");
      const agent = { sendId: "send-1", agentLabel: "claude · toko", status: "failed" as const, error: "The pane is closed." };
      const added = await repos.notifications.addAgent(card.id, "2026-10-20T10:00:00.000Z", agent);
      expect(added).toMatchObject({ kind: "agent", cardId: card.id, dueAt: "2026-10-20T10:00:00.000Z", readAt: null, cardTitle: "Fix the drag", agent });
      const [listed] = await repos.notifications.list();
      expect(listed).toEqual(added);
      await repos.notifications.markRead([added.id]);
      expect((await repos.notifications.list())[0]?.readAt).not.toBeNull();
    });

    it("addAgent: a second notification of the same card at the same time is rejected (UNIQUE kind, card, time)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body", "Fix the drag");
      const agent = { sendId: "send-1", agentLabel: "pi", status: "replied" as const, error: null };
      await repos.notifications.addAgent(card.id, "2026-10-20T10:00:00.000Z", agent);
      await expect(repos.notifications.addAgent(card.id, "2026-10-20T10:00:00.000Z", { ...agent, sendId: "send-2" })).rejects.toThrow();
      await repos.notifications.addAgent(card.id, "2026-10-20T10:00:00.001Z", { ...agent, sendId: "send-2" });
      expect(await repos.notifications.list()).toHaveLength(2);
    });

    it("markAgentRead marks read only the unread agent notifications of the send (H37)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body", "Fix the drag");
      const agent = { agentLabel: "pi", status: "replied" as const, error: null };
      const one = await repos.notifications.addAgent(card.id, "2026-10-20T10:00:00.000Z", { ...agent, sendId: "send-1" });
      const two = await repos.notifications.addAgent(card.id, "2026-10-20T10:01:00.000Z", { ...agent, sendId: "send-2" });
      await repos.notifications.markAgentRead("send-1");
      const read = Object.fromEntries((await repos.notifications.list()).map((item) => [item.id, item.readAt !== null]));
      expect(read).toEqual({ [one.id]: true, [two.id]: false });
    });

    it("addReceived stores an unread received notification with its sender (card-transfer)", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Body", "Fix the drag");
      const added = await repos.notifications.addReceived(card.id, "2026-11-10T10:00:00.000Z", "Tower");
      expect(added).toMatchObject({ kind: "received", cardId: card.id, dueAt: "2026-11-10T10:00:00.000Z", readAt: null, cardTitle: "Fix the drag", agent: null, sender: "Tower" });
      expect(await repos.notifications.list()).toEqual([added]);
      await repos.cards.deleteCard(card.id);
      expect(await repos.notifications.list()).toEqual([]);
    });
  });
}
