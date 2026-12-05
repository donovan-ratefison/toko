import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearModelCache, listModels, modelPrice } from "./models";

function modelsResponse(): Response {
  return new Response(
    JSON.stringify({
      data: [
        { id: "m/one", name: "Model One", pricing: { prompt: "0.0000015", completion: "0.000002" } },
        { id: "m/two", name: "Model Two", pricing: {} },
        // A router model: OpenRouter gives "-1" for a variable price.
        { id: "m/three", name: "Model Three", pricing: { prompt: "-1", completion: "-1" } },
      ],
    }),
    { status: 200 },
  );
}

beforeEach(() => {
  clearModelCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listModels", () => {
  it("parses ids, names and per-1k prices, caches the list, and modelPrice is null for an unknown or unpriced model", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(modelsResponse()));
    vi.stubGlobal("fetch", fetchMock);
    const models = await listModels();
    await listModels();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(models).toHaveLength(3);
    expect(models[0]).toEqual({ id: "m/one", name: "Model One", promptPriceUsdPer1k: 0.0015, completionPriceUsdPer1k: 0.002 });
    expect(modelPrice(models, "m/one")).toEqual({ promptPriceUsdPer1k: 0.0015, completionPriceUsdPer1k: 0.002 });
    expect(["m/two", "m/three", "nope"].map((id) => modelPrice(models, id))).toEqual([null, null, null]);
  });

  it("returns an empty list when the endpoint fails", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("down"))));
    expect(await listModels()).toEqual([]);
  });
});
