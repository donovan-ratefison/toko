// Contract of the AI providers (change robot-dock, design 0). The mock implements it today,
// the OpenRouter client implements the same interface in a later lot.

export interface AIUsage {
  inputTokens: number;
  outputTokens: number;
  /** Null when the provider gives no price (the mock uses mock prices). */
  costUsd: number | null;
}

export interface AIRequest {
  provider: string;
  model: string;
  system: string;
  user: string;
  signal: AbortSignal;
  /** Hint for the mock provider: id of its deterministic transform. The real client ignores it. */
  mockTransform?: string | null;
  /** Sampling parameters of this run (change bots-openrouter). */
  params?: { temperature?: number; maxTokens?: number };
  /** H41: the answer kind; the Herdr provider picks result.md or result.json and checks the JSON. Default "text". */
  output?: "text" | "plan";
}

export interface AIResult {
  text: string;
  usage: AIUsage;
}

export interface AIProvider {
  id: string;
  /** Streams deltas through onChunk, then resolves with the full text and the usage. */
  run(request: AIRequest, onChunk: (delta: string) => void): Promise<AIResult>;
}
