// Storage of the phone page: localStorage only. Every access is in try/catch: private mode, a full disk or
// disabled site data must not break the page; the page then works for the session only.
import type { MobileAgent, MobileBoard, MobileCard } from "@/domain/mobile";
import type { LocalCard } from "./outbox";

const TOKEN_KEY = "toko-mobile-token";
const DEVICE_KEY = "toko-mobile-device";
const CARDS_KEY = "toko-mobile-cards";
const AGENTS_KEY = "toko-mobile-agents";
const BOARDS_KEY = "toko-mobile-boards";
const BOARD_CARDS_KEY = "toko-mobile-board-cards";
const MAX_CARDS = 500;
const MAX_CACHED_BOARDS = 10;

export interface StoredDevice {
  id: string;
  name: string;
}

function readText(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeText(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Not stored: the value lives in memory until the page closes.
  }
}

function readJson<T>(key: string, valid: (value: unknown) => value is T, fallback: T): T {
  try {
    const value: unknown = JSON.parse(readText(key) ?? "null");
    return valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

const isArray = (value: unknown): value is never[] => Array.isArray(value);
const isDevice = (value: unknown): value is StoredDevice =>
  typeof value === "object" && value !== null && typeof (value as StoredDevice).id === "string";

export const loadToken = (): string | null => readText(TOKEN_KEY);
export const saveToken = (token: string): void => writeText(TOKEN_KEY, token);
export const clearToken = (): void => writeText(TOKEN_KEY, null);

export const loadDevice = (): StoredDevice | null => readJson(DEVICE_KEY, isDevice, null);
export const saveDevice = (device: StoredDevice): void => writeText(DEVICE_KEY, JSON.stringify(device));

/** Local cards, newest first. */
export const loadCards = (): LocalCard[] => readJson<LocalCard[]>(CARDS_KEY, isArray, []);

/** Keeps the last 500 cards, and every card that is not on the desktop yet. Returns the kept list. */
export function saveCards(cards: LocalCard[]): LocalCard[] {
  const kept = cards.filter((card, index) => index < MAX_CARDS || card.state === "local");
  writeText(CARDS_KEY, JSON.stringify(kept));
  return kept;
}

/** The last agent list from the desktop, for the offline display. */
export const loadAgents = (): MobileAgent[] => readJson<MobileAgent[]>(AGENTS_KEY, isArray, []);
export const saveAgents = (agents: MobileAgent[]): void => writeText(AGENTS_KEY, JSON.stringify(agents));

/** The last board list from the desktop, for the offline display. */
export const loadBoards = (): MobileBoard[] => readJson<MobileBoard[]>(BOARDS_KEY, isArray, []);
export const saveBoards = (boards: MobileBoard[]): void => writeText(BOARDS_KEY, JSON.stringify(boards));

/** The last card list of a board, newest board first. */
interface CachedBoard {
  boardId: string;
  cards: MobileCard[];
}
const loadCachedBoards = (): CachedBoard[] => readJson<CachedBoard[]>(BOARD_CARDS_KEY, isArray, []);

/** The last card list of the board, null when the phone has none. */
export function loadBoardCards(boardId: string): MobileCard[] | null {
  const cards = loadCachedBoards().find((entry) => entry?.boardId === boardId)?.cards;
  return Array.isArray(cards) ? cards : null;
}

/** Keeps the card lists of the last 10 boards that were opened. */
export function saveBoardCards(boardId: string, cards: MobileCard[]): void {
  const others = loadCachedBoards().filter((entry) => entry?.boardId !== boardId);
  writeText(BOARD_CARDS_KEY, JSON.stringify([{ boardId, cards }, ...others].slice(0, MAX_CACHED_BOARDS)));
}
