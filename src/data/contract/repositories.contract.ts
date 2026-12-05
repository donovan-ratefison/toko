import type { Repositories } from "@/data/repositories";
import { afterEach, beforeEach, describe, vi } from "vitest";
import { describeBoardImagesContract } from "./board-images.contract";
import { describeBoardLinksContract } from "./board-links.contract";
import { describeBoardsContract } from "./boards.contract";
import { describeCardSendsContract } from "./card-send.contract";
import { describeCardTimeContract } from "./card-time.contract";
import { describeCardStacksContract } from "./card-stacks.contract";
import { describeImagesContract } from "./images.contract";
import { describeNotificationsContract } from "./notifications.contract";
import { describeCardsContract } from "./cards.contract";
import { describeHighlightsContract } from "./highlights.contract";
import { describePlacementsContract } from "./placements.contract";
import { describeRobotsContract } from "./robots.contract";
import { describeSearchContract } from "./search.contract";
import { describeSettingsContract } from "./settings.contract";
import { describeSnapshotsContract } from "./snapshots.contract";
import { describeTagsContract } from "./tags.contract";
import { describeTimeblocksContract } from "./timeblocks.contract";
import { describeTransferContract } from "./transfer.contract";
import type { ContractContext } from "./helpers";

/**
 * Contract suite for a Repositories implementation (design 3.1).
 * Each adapter runs it against a fresh store: describeRepositoriesContract("memory", ...).
 */
export function describeRepositoriesContract(label: string, create: () => Promise<Repositories>): void {
  describe(label, () => {
    let repos: Repositories;

    beforeEach(async () => {
      // Fake clock: rows created in sequence get distinct dates, so order rules are testable.
      vi.useFakeTimers();
      repos = await create();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const ctx: ContractContext = { getRepos: () => repos, create };
    describeCardsContract(ctx);
    describeSnapshotsContract(ctx);
    describeBoardsContract(ctx);
    describeBoardImagesContract(ctx);
    describeBoardLinksContract(ctx);
    describeImagesContract(ctx);
    describePlacementsContract(ctx);
    describeTagsContract(ctx);
    describeRobotsContract(ctx);
    describeSettingsContract(ctx);
    describeNotificationsContract(ctx);
    describeTimeblocksContract(ctx);
    describeHighlightsContract(ctx);
    describeCardSendsContract(ctx);
    describeCardTimeContract(ctx);
    describeCardStacksContract(ctx);
    describeSearchContract(ctx);
    describeTransferContract(ctx);
  });
}
