// The one factory of the AI providers (change robot-dock design 2.3, bots-openrouter design 2.4).
// Without an API key the mock answers; with one, the OpenRouter client runs.
// The config comes from resolveProviderConfig: the key from api-key.ts, the base URL from app_setting.
import type { Repositories } from "@/data/repositories";
import { readApiKey } from "./api-key";
import { createMockProvider } from "./mock";
import { createOpenRouterProvider, OPENROUTER_BASE_URL } from "./openrouter";
import type { AIProvider } from "./types";

export interface ProviderConfig {
  apiKey: string | null;
  baseUrl: string | null;
}

export const OPENROUTER_BASE_URL_SETTING = "openrouter.base_url";

export async function resolveProviderConfig(repos: Repositories): Promise<ProviderConfig> {
  const [apiKey, baseUrl] = await Promise.all([
    readApiKey(repos),
    repos.appSettings.get(OPENROUTER_BASE_URL_SETTING),
  ]);
  return { apiKey, baseUrl };
}

export function createProvider(config?: Partial<ProviderConfig>): AIProvider {
  const apiKey = config?.apiKey ?? null;
  if (apiKey === null || apiKey.trim() === "") return createMockProvider();
  return createOpenRouterProvider({ apiKey: apiKey.trim(), baseUrl: config?.baseUrl?.trim() || OPENROUTER_BASE_URL });
}

export { OPENROUTER_BASE_URL } from "./openrouter";
export { clearApiKey, keyringMissing, moveApiKeyToKeyring, readApiKey, saveApiKey } from "./api-key";
export type { AIProvider, AIRequest, AIResult, AIUsage } from "./types";
export { estimateCostUsd, estimateTokens, composeRun, DEFAULT_MODEL_ID, MOCK_PRICE_USD_PER_1K } from "./compose";
