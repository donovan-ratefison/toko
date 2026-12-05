// Tests of the provenance comment of a reply card.
import { expect, it } from "vitest";
import { LOCAL_HOST_ID, type CardSend } from "@/domain/herdr";
import { isProvenance, replyProvenance, replyUpdatedNote } from "./provenance";

/** A local time, as the comment shows it. */
const SENT = new Date(2026, 9, 23, 9, 5, 0).toISOString();
const REPLIED = new Date(2026, 9, 23, 9, 9, 12).toISOString();

function send(partial: Partial<CardSend> = {}): CardSend {
  return {
    cardId: "src",
    hostId: LOCAL_HOST_ID,
    hostLabel: "This computer",
    agent: "claude",
    paneLabel: "impl-ui",
    placeLabel: "toko / agents",
    sentAt: SENT,
    repliedAt: REPLIED,
    templateNames: [],
    clearFirst: false, delivered: true,
    ...partial,
  } as CardSend;
}

it("replyProvenance has every part, leaves out the absent ones and names an SSH host by its label", () => {
  expect(replyProvenance(send({ templateNames: ["Plan first", "Tests"], clearFirst: true }))).toBe(
    "Reply from claude · impl-ui · toko / agents · local · sent 2026-10-23 09:05 · replied in 4 min 12 s · templates: Plan first, Tests · context cleared · [Source card](#card-src)",
  );
  expect(replyProvenance(send({ paneLabel: "claude", placeLabel: "", repliedAt: null }))).toBe(
    "Reply from claude · local · sent 2026-10-23 09:05 · [Source card](#card-src)",
  );
  expect(replyProvenance(send({ hostId: "h1", hostLabel: "Tower" }))).toContain(" · toko / agents · Tower · sent ");
});

it("replyUpdatedNote gives the agent and the time", () => {
  expect(replyUpdatedNote(send())).toBe("Reply updated by claude · impl-ui · replied in 4 min 12 s");
});

it("isProvenance: an ai comment that starts with Reply from", () => {
  expect(isProvenance({ source: "ai", body: replyProvenance(send()) })).toBe(true);
  expect(isProvenance({ source: "manual", body: "Reply from me" })).toBe(false);
  expect(isProvenance({ source: "ai", body: "Reply updated by claude" })).toBe(false);
});
