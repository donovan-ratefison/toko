// @vitest-environment jsdom
// Card reminder state: due, scheduled, done (change card-reminder).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { useAppStore } from "@/app/store";
import type { NotificationItem } from "@/domain/types";
import { useCardReminderState } from "./card-reminder";

function Probe({ remindAt }: { remindAt: string | null }) {
  return <span data-testid="probe" data-state={useCardReminderState("c1", remindAt) ?? "none"} />;
}

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function notification(readAt: string | null): NotificationItem {
  return {
    id: "n1",
    kind: "reminder",
    cardId: "c1",
    dueAt: "2020-01-01T09:00:00.000Z",
    readAt,
    createdAt: "2020-01-01T09:00:00.000Z",
    cardTitle: "Card", agent: null, sender: null,
  };
}

describe("useCardReminderState", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  async function stateOf(notifications: NotificationItem[], remindAt: string | null): Promise<string | null> {
    useAppStore.setState({ notifications });
    await act(async () => {
      root.render(<Probe remindAt={remindAt} />);
    });
    return container.querySelector('[data-testid="probe"]')?.getAttribute("data-state") ?? null;
  }

  const PAST = "2020-01-01T09:00:00.000Z";
  it.each([
    ["an unread notification: due", [notification(null)], PAST, "due"],
    ["a past reminder not synced yet: due", [], PAST, "due"],
    ["a future reminder without notification: scheduled", [], "2999-01-01T09:00:00.000Z", "scheduled"],
    ["no reminder: no state", [notification(null)], null, "none"],
    ["a past reminder with a read notification: done", [notification("2020-01-01T10:00:00.000Z")], PAST, "done"],
  ])("%s", async (_, notifications, remindAt, state) => {
    expect(await stateOf(notifications, remindAt)).toBe(state);
  });
});
