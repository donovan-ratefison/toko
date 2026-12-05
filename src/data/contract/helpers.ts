import { EMPTY_DOC } from "@/domain/card";
import type { Board, Card, Placement } from "@/domain/types";
import type { Repositories } from "@/data/repositories";
import { expect, vi } from "vitest";

type CreateRepos = () => Promise<Repositories>;

export interface ContractContext {
  getRepos: () => Repositories;
  create: CreateRepos;
}

/** Moves the fake clock forward so rows created later get distinct dates. */
export function tick(ms = 1_000): void {
  vi.setSystemTime(Date.now() + ms);
}

export async function makeCard(repos: Repositories, bodyMd: string, title?: string): Promise<Card> {
  if (title === undefined) return repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd });
  return repos.cards.create({ bodyDoc: EMPTY_DOC, bodyMd, title });
}

export async function makeBoard(repos: Repositories, name: string): Promise<Board> {
  return repos.boards.create(name);
}

export async function placeCard(repos: Repositories, boardId: string, cardId: string, x = 0, y = 0): Promise<Placement> {
  return repos.boards.place({ boardId, cardId, x, y });
}

async function captureError(run: () => Promise<unknown>): Promise<unknown> {
  try {
    return await run();
  } catch (error) {
    return error;
  }
}

async function expectError(run: () => Promise<unknown>, name: string, message: string): Promise<void> {
  const error = await captureError(run);
  expect((error as Error).name).toBe(name);
  expect((error as Error).message).toBe(message);
}

/** design 3.1: card, board and placement ids give a NotFoundError; frame, tag,
 * comment and link ids give a ValidationError with the same message pattern. */
export async function expectNotFound(run: () => Promise<unknown>, id: string, entity: string = "card"): Promise<void> {
  const name =
    entity === "card" || entity === "board" || entity === "board group" || entity === "placement"
      ? "NotFoundError"
      : "ValidationError";
  await expectError(run, name, `${entity} not found: ${id}`);
}

export async function expectValidation(run: () => Promise<unknown>, message: string): Promise<void> {
  await expectError(run, "ValidationError", message);
}
