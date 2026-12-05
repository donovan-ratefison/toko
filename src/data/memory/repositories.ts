import { createCardSendRepository } from "./card-send-repository";
import { createCardTimeRepository } from "./card-time-repository";
import { createCardStackRepository } from "./card-stack-repository";
import type { Repositories } from "@/data/repositories";
import { createAppSettingRepository } from "./app-setting-repository";
import { createBoardRepository } from "./board-repository";
import { createCardRepository } from "./card-repository";
import { createDockRepository } from "./dock-repository";
import { createHighlightRepository } from "./highlight-repository";
import { createMemoryStore } from "./memory-store";
import { createNotificationRepository } from "./notification-repository";
import { createRobotRepository } from "./robot-repository";
import { createRunRepository } from "./run-repository";
import { createSearchService } from "./search-service";
import { createTagRepository } from "./tag-repository";
import { createTimeblockRepository } from "./timeblock-repository";
import { createTransferService } from "./transfer-service";

export function createMemoryRepositories(): Repositories {
  const store = createMemoryStore();
  return {
    cards: createCardRepository(store),
    boards: createBoardRepository(store),
    tags: createTagRepository(store),
    robots: createRobotRepository(store),
    dockItems: createDockRepository(store),
    runs: createRunRepository(store),
    appSettings: createAppSettingRepository(store),
    notifications: createNotificationRepository(store),
    timeblocks: createTimeblockRepository(store),
    highlights: createHighlightRepository(store),
    cardSends: createCardSendRepository(store),
    cardTime: createCardTimeRepository(store),
    cardStacks: createCardStackRepository(store),
    search: createSearchService(store),
    transfer: createTransferService(store),
  };
}
