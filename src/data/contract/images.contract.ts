import { describe, expect, it } from "vitest";
import { type ContractContext, expectNotFound, expectValidation, makeCard, tick } from "./helpers";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const JPEG = "data:image/jpeg;base64,/9j/4AAQ";

export function describeImagesContract(ctx: ContractContext): void {
  describe("card images", () => {
    it("addImage, listImages, listImageIds, deleteImage and restoreImage", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "With images");
      const other = await makeCard(repos, "Without images");
      const first = await repos.cards.addImage(card.id, PNG);
      tick();
      const second = await repos.cards.addImage(card.id, JPEG);
      expect(await repos.cards.listImages([card.id, other.id])).toEqual({ [card.id]: [first, second], [other.id]: [] });
      await repos.cards.deleteImage(first.id);
      expect((await repos.cards.listImages([card.id]))[card.id]).toEqual([second]);
      await repos.cards.restoreImage(first);
      expect((await repos.cards.listImages([card.id]))[card.id]).toEqual([first, second]);
      await expectNotFound(() => repos.cards.deleteImage("missing"), "missing", "image");
      // listImageIds gives the ids of listImages, same order.
      {
        const card = await makeCard(repos, "With images");
        const other = await makeCard(repos, "Without images");
        const first = await repos.cards.addImage(card.id, PNG);
        tick();
        const second = await repos.cards.addImage(card.id, JPEG);
        expect(await repos.cards.listImageIds([card.id, other.id])).toEqual({ [card.id]: [first.id, second.id], [other.id]: [] });
        expect(await repos.cards.listImageIds([])).toEqual({});
      }
    });

    it("addImage refuses what is not an image data URL; deleteCard removes the images and restoreSnapshot brings them back", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Card");
      await expectValidation(() => repos.cards.addImage(card.id, "data:text/plain;base64,aGk="), "Only images can be added");
      // DeleteCard removes the images and restoreSnapshot brings them back.
      {
        const card = await makeCard(repos, "Card");
        const image = await repos.cards.addImage(card.id, PNG);
        const snapshot = await repos.cards.snapshot(card.id);
        expect(snapshot.images).toEqual([image]);
        await repos.cards.deleteCard(card.id);
        await repos.cards.restoreSnapshot(snapshot);
        expect((await repos.cards.listImages([card.id]))[card.id]).toEqual([image]);
      }
    });

    it("exportAll and importAll carry the images", async () => {
      const repos = ctx.getRepos();
      const card = await makeCard(repos, "Card");
      const image = await repos.cards.addImage(card.id, PNG);
      const exported = await repos.transfer.exportAll();
      expect(exported.images).toEqual([image]);
      const fresh = await ctx.create();
      await fresh.transfer.importAll(exported);
      expect((await fresh.cards.listImages([card.id]))[card.id]).toEqual([image]);
    });
  });
}
