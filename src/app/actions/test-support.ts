// Shared helpers for the store tests: memory adapter, fake platform, seeded data.
import type { StoreApi } from "zustand/vanilla";
import type { Mock } from "vitest";
import { toast } from "sonner";
import type { AppState } from "@/app/state";
import { createCommandStack } from "@/app/commands";
import { createAppStore } from "@/app/store";
import { replyTiming } from "@/app/actions/herdr";
import { createFakePlatform, type FakePlatform } from "@/app/test-platform";
import { reloadBoard, reloadSidebar } from "@/app/load";
import { createMemoryRepositories } from "@/data/memory/repositories";
import type { Repositories } from "@/data/repositories";
import { EMPTY_DOC } from "@/domain/card";
import type { Card, JsonDoc } from "@/domain/types";
import type { NotifyChannels, NotifyEvent, NotifySettings } from "@/domain/notify-settings";

const toastMock = toast as unknown as Mock;

// The store tests read reply.md twice without the wait of a real agent.
replyTiming.stableMs = 0;

export interface TestApp {
  store: StoreApi<AppState>;
  repos: Repositories;
  platform: FakePlatform;
  boardId: string;
  /** Reloads the board and the sidebar after direct seeding in the repositories. */
  refresh(): Promise<void>;
}

/** A store with its own memory repositories and a fake platform, already initialized. */
export async function makeApp(): Promise<TestApp> {
  const repos = createMemoryRepositories();
  const platform = createFakePlatform();
  // The built-in robots, library robots and prompt templates would add cards to every test app:
  // tests that need them set the markers back to false before init.
  platform.robotsSeeded = true;
  platform.libraryRobotsSeeded = true;
  platform.oldAnswersTagged = true;
  platform.promptTemplatesSeeded = true;
  const store = createAppStore({ createRepositories: async () => repos, platform });
  await store.getState().init();
  // Herdr 2 (change herdr2) is off in the test apps: its fake world would add hosts and agents to the Herdr 1 tests.
  // The Herdr 2 tests turn it on.
  const { settings, setSettings } = store.getState();
  setSettings({ herdr: { ...settings.herdr, hc: { ...settings.herdr.hc, enabled: false } } });
  const board = store.getState().board;
  if (board === null) throw new Error("init did not load a board");
  const refresh = async (): Promise<void> => {
    const ctx = {
      set: store.setState,
      get: store.getState,
      platform,
      stack: createCommandStack(),
      createRepositories: async () => repos,
    };
    await reloadBoard(ctx);
    await reloadSidebar(ctx);
  };
  return { store, repos, platform, boardId: board.id, refresh };
}

export function doc(text: string): JsonDoc {
  return text === ""
    ? EMPTY_DOC
    : { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] };
}

export async function seedCard(repos: Repositories, bodyMd: string, title?: string): Promise<Card> {
  return repos.cards.create({ bodyDoc: doc(bodyMd), bodyMd, title });
}

/** The last toast message, or undefined when nothing was notified. */
export function lastToastMessage(): string | undefined {
  const call = toastMock.mock.lastCall;
  return call === undefined ? undefined : (call[0] as string);
}

/** Waits for the pending microtasks (fire-and-forget toast actions). */
export function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The action payload of the last toast, for the Undo buttons. */
export function lastToastAction(): { label: string; onClick: () => void } | undefined {
  const call = toastMock.mock.lastCall;
  if (call === undefined) return undefined;
  const options = call[1] as { action?: { label: string; onClick: () => void } } | undefined;
  return options?.action;
}

/** Changes the channels of one notification event (Settings.notifications). */
export function setChannels(app: TestApp, event: NotifyEvent, patch: Partial<NotifyChannels>): void {
  const { notifications } = app.store.getState().settings;
  app.store.getState().setSettings({
    notifications: { ...notifications, events: { ...notifications.events, [event]: { ...notifications.events[event], ...patch } } },
  });
}

/** Turns on the ntfy push with a valid topic. */
export function enableNtfy(app: TestApp, patch: Partial<NotifySettings["ntfy"]> = {}): void {
  const { notifications } = app.store.getState().settings;
  app.store.getState().setSettings({
    notifications: { ...notifications, ntfy: { ...notifications.ntfy, enabled: true, topic: "toko-test", ...patch } },
  });
}
