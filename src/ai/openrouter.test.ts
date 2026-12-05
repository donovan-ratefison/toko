import { afterEach, describe, expect, it, vi } from "vitest";
import { createOpenRouterProvider, sseDataLines } from "./openrouter";

const CONFIG = { apiKey: "sk-test", baseUrl: "https://openrouter.ai/api/v1" };

function sseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(stream, { status });
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status });
}

const REQUEST = {
  provider: "openrouter",
  model: "openrouter/auto",
  system: "Be terse.",
  user: "Say hello.",
  signal: new AbortController().signal,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sseDataLines", () => {
  it("keeps the data payloads and drops comments and empty lines", () => {
    const lines = sseDataLines(': OPENROUTER PROCESSING\n\ndata: {"a":1}\n\ndata: [DONE]\n');
    expect(lines).toEqual(['{"a":1}', "[DONE]"]);
  });
});

describe("createOpenRouterProvider", () => {
  it("streams the deltas, captures the usage, and posts the expected body with the runtime parameters", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init: RequestInit) => {
        calls.push({ url, init });
        return Promise.resolve(
          sseResponse([
            'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
            ": keepalive comment\n\n",
            'data: {"choices":[{"delta":{"content":"lo"}}],"usage":{"prompt_tokens":5,"completion_tokens":2,"cost":0.001}}\n\n',
            "data: [DONE]\n\n",
          ]),
        );
      }),
    );
    const provider = createOpenRouterProvider(CONFIG);
    const chunks: string[] = [];
    const result = await provider.run({ ...REQUEST }, (delta) => chunks.push(delta));

    expect(chunks.join("")).toBe("Hello");
    expect(result.text).toBe("Hello");
    expect(result.usage).toEqual({ inputTokens: 5, outputTokens: 2, costUsd: 0.001 });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, unknown>;
    expect(body.model).toBe("openrouter/auto");
    expect(body.stream).toBe(true);
    expect((body.messages as unknown[]).length).toBe(2);
    expect(body.temperature).toBeUndefined();

    // The runtime parameters go into the request body.
    await provider.run({ ...REQUEST, params: { temperature: 0.3, maxTokens: 120 } }, () => undefined);
    const withParams = JSON.parse(String(calls[1]?.init.body)) as Record<string, unknown>;
    expect([withParams.temperature, withParams.max_tokens]).toEqual([0.3, 120]);
  });

  it("rejects with the server message on an HTTP error", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(jsonResponse({ error: { message: "Bad key" } }, 401))));
    const provider = createOpenRouterProvider(CONFIG);
    await expect(provider.run({ ...REQUEST }, () => undefined)).rejects.toThrow("Bad key");
  });

  it("rejects with an AbortError when cancelled", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(sseResponse(['data: {"choices":[{"delta":{"content":"x"}}]}\n\n']))));
    const controller = new AbortController();
    const provider = createOpenRouterProvider(CONFIG);
    const run = provider.run({ ...REQUEST, signal: controller.signal }, () => undefined);
    controller.abort();
    await expect(run).rejects.toThrow(/aborted/i);
  });
});
