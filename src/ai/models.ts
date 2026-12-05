// The OpenRouter model registry (change bots-openrouter, design 2.3):
// ids, display names and prices, used by the pickers and the cost estimates.
import { getJson } from "@/platform/ai-http";
import { OPENROUTER_BASE_URL } from "./openrouter";

export interface AIModelInfo {
  id: string;
  name: string;
  promptPriceUsdPer1k: number | null;
  completionPriceUsdPer1k: number | null;
}

interface ModelsPayload {
  data?: {
    id?: string;
    name?: string;
    pricing?: { prompt?: string; completion?: string };
  }[];
}

let cache: AIModelInfo[] | null = null;

function priceOf(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  // OpenRouter gives "-1" for a router model with a variable price: no price.
  return Number.isFinite(parsed) && parsed >= 0 ? parsed * 1000 : null;
}

/** Model ids, names and per-1k-token prices. Empty list when the endpoint is unreachable. */
export async function listModels(baseUrl: string = OPENROUTER_BASE_URL): Promise<AIModelInfo[]> {
  if (cache !== null) return cache;
  try {
    const payload = await getJson<ModelsPayload>(`${baseUrl}/models`);
    const models = (payload.data ?? [])
      .filter((model) => typeof model.id === "string")
      .map((model) => ({
        id: model.id ?? "",
        name: model.name ?? (model.id ?? ""),
        promptPriceUsdPer1k: priceOf(model.pricing?.prompt),
        completionPriceUsdPer1k: priceOf(model.pricing?.completion),
      }));
    if (models.length > 0) cache = models;
    return models;
  } catch {
    return [];
  }
}

export function modelPrice(
  models: AIModelInfo[],
  id: string,
): { promptPriceUsdPer1k: number; completionPriceUsdPer1k: number } | null {
  const model = models.find((item) => item.id === id);
  if (model === undefined || model.promptPriceUsdPer1k === null || model.completionPriceUsdPer1k === null) return null;
  return { promptPriceUsdPer1k: model.promptPriceUsdPer1k, completionPriceUsdPer1k: model.completionPriceUsdPer1k };
}

export function clearModelCache(): void {
  cache = null;
}
