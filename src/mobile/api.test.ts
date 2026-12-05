// @vitest-environment jsdom
// Relay client: Bearer token, 401 forgets the token, network error and 503 are offline, error text from the body.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, onUnpaired } from "./api";
import { loadToken, saveToken } from "./storage";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api", () => {
  it("posts JSON to /api/<action> with the Bearer token", async () => {
    saveToken("secret");
    fetchMock.mockResolvedValue(json(200, { agents: [] }));
    const result = await api("agents", {});
    expect(result).toEqual({ ok: true, data: { agents: [] } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/agents");
    expect(init.method).toBe("POST");
    expect(init.body).toBe("{}");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer secret");
  });

  it("sends no token with pair", async () => {
    saveToken("old");
    fetchMock.mockResolvedValue(json(200, { deviceId: "d1", token: "new" }));
    await api("pair", { code: "c", deviceName: "Phone" });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("401 forgets the token and calls the unpaired handler", async () => {
    saveToken("secret");
    const handler = vi.fn();
    onUnpaired(handler);
    fetchMock.mockResolvedValue(json(401, { error: "This phone is not paired. Scan a new QR code." }));
    const result = await api("threads", {});
    expect(result).toEqual({ ok: false, offline: false, status: 401, error: "This phone is not paired. Scan a new QR code." });
    expect(loadToken()).toBeNull();
    expect(handler).toHaveBeenCalledOnce();
  });

  it("a network error is offline", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const result = await api("agents", {});
    expect(result).toMatchObject({ ok: false, offline: true });
  });

  it("503 is offline", async () => {
    fetchMock.mockResolvedValue(json(503, { error: "Toko did not answer." }));
    expect(await api("agents", {})).toMatchObject({ ok: false, offline: true, error: "Toko did not answer." });
  });

  it("another status gives the error text of the body", async () => {
    saveToken("secret");
    fetchMock.mockResolvedValue(json(404, { error: "This card is not on the desktop yet." }));
    expect(await api("send", { cardId: "c" })).toEqual({ ok: false, offline: false, status: 404, error: "This card is not on the desktop yet." });
    expect(loadToken()).toBe("secret");
  });

  it("a status without a JSON body gives a readable text", async () => {
    fetchMock.mockResolvedValue(new Response("oops", { status: 500 }));
    const result = await api("agents", {});
    expect(result).toMatchObject({ ok: false, offline: false, status: 500 });
    expect(result.ok ? "" : result.error).toContain("500");
  });
});
