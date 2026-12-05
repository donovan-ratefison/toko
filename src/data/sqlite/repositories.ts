import { createCardSendRepository } from "./card-send-repository";
import { createCardTimeRepository } from "./card-time-repository";
import { createCardStackRepository } from "./card-stack-repository";
import type { Repositories } from "@/data/repositories";
import { createAppSettingRepository } from "./app-setting-repository";
import { createBoardRepository } from "./board-repository";
import { createDockRepository } from "./dock-repository";
import { createCardRepository } from "./card-repository";
import { openDatabase, type SqlDatabase } from "./db";
import { createFrameQueries } from "./frame-queries";
import { createBoardImageQueries } from "./board-image-queries";
import { createHighlightRepository } from "./highlight-repository";
import { healAutoTitles } from "./heal-titles";
import { createLabelQueries } from "./label-queries";
import { createNotificationRepository } from "./notification-repository";
import { createRobotRepository } from "./robot-repository";
import { createRunRepository } from "./run-repository";
import { createSearchService } from "./search-service";
import { createTagRepository } from "./tag-repository";
import { createTimeblockRepository } from "./timeblock-repository";
import { createTransferService } from "./transfer-service";

export function createSqliteRepositoriesWith(db: SqlDatabase): Repositories {
  return {
    cards: createCardRepository(db),
    boards: { ...createBoardRepository(db), ...createFrameQueries(db), ...createLabelQueries(db), ...createBoardImageQueries(db) },
    tags: createTagRepository(db),
    robots: createRobotRepository(db),
    dockItems: createDockRepository(db),
    runs: createRunRepository(db),
    appSettings: createAppSettingRepository(db),
    notifications: createNotificationRepository(db),
    timeblocks: createTimeblockRepository(db),
    highlights: createHighlightRepository(db),
    cardSends: createCardSendRepository(db),
    cardTime: createCardTimeRepository(db),
    cardStacks: createCardStackRepository(db),
    search: createSearchService(db),
    transfer: createTransferService(db),
  };
}

export async function createSqliteRepositories(): Promise<Repositories> {
  const db = await openDatabase();
  await healAutoTitles(db);
  return createSqliteRepositoriesWith(db);
}
