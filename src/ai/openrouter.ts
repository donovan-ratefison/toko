// The OpenRouter provider (change bots-openrouter, design 2.2): chat completions with
// streaming over server-sent events, and the real usage from the final chunk.
import { estimateCostUsd, estimateTokens } from "./compose";
import { postJson } from "@/platform/ai-http";
import type { AIProvider, AIRequest, AIResult, AIUsage } from "./types";

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";

interface StreamChunk {
  choices?: { delta?: { content?: string | null } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    cost?: number | string;
  } | null;
}

function abortError(): DOMException {
  return new DOMException("This operation was aborted", "AbortError");
}

/** Splits an SSE payload into the data lines, comments dropped. */
export function sseDataLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("data: "))
    .map((line) => line.slice("data: ".length));
}

export function createOpenRouterProvider(config: { apiKey: string; baseUrl: string }): AIProvider {
  const { apiKey, baseUrl } = config;

  async function run(request: AIRequest, onChunk: (delta: string) => void): Promise<AIResult> {
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      stream: true,
      usage: { include: true },
    };
    if (request.params?.temperature !== undefined) body.temperature = request.params.temperature;
    if (request.params?.maxTokens !== undefined) body.max_tokens = request.params.maxTokens;

    const response = await postJson(
      `${baseUrl}/chat/completions`,
      { Authorization: `Bearer ${apiKey}`, "X-Title": "Toko" },
      body,
      request.signal,
    );
    if (!response.ok) {
      let message = `${response.status}`;
      try {
        const parsed = (await response.json()) as { error?: { message?: string } };
        if (parsed.error?.message !== undefined) message = parsed.error.message;
      } catch {
        // No json body: the status code is the message.
      }
      throw new Error(message);
    }

    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let text = "";
    let usage: AIUsage | null = null;
    let buffer = "";
    try {
      for (;;) {
        if (request.signal.aborted) throw abortError();
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const payload of sseDataLines(lines.join("\n"))) {
          if (payload === "[DONE]") continue;
          let chunk: StreamChunk;
          try {
            chunk = JSON.parse(payload) as StreamChunk;
          } catch {
            continue;
          }
          const delta = chunk.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta !== "") {
            text += delta;
            onChunk(delta);
          }
          if (chunk.usage !== undefined && chunk.usage !== null) {
            usage = {
              inputTokens: chunk.usage.prompt_tokens ?? 0,
              outputTokens: chunk.usage.completion_tokens ?? 0,
              costUsd: chunk.usage.cost === undefined ? null : Number(chunk.usage.cost),
            };
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
    if (request.signal.aborted) throw abortError();

    const inputTokens = usage?.inputTokens ?? estimateTokens(request.system + request.user);
    const outputTokens = usage?.outputTokens ?? estimateTokens(text);
    return {
      text,
      usage: {
        inputTokens,
        outputTokens,
        costUsd: usage?.costUsd ?? estimateCostUsd(inputTokens + outputTokens),
      },
    };
  }

  return { id: "openrouter", run };
}
