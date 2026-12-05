// The OpenRouter key moves from app_setting to the system keyring only when the keyring gives it back.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryRepositories } from "@/data/memory/repositories";

const store = new Map<string, string>();
let broken = false;
function check(): void {
  if (broken) throw new Error("no Secret Service");
}
const keyring = {
  get: vi.fn(async (name: string) => (check(), store.get(name) ?? null)),
  set: vi.fn(async (name: string, value: string) => (check(), void store.set(name, value))),
  delete: vi.fn(async (name: string) => void store.delete(name)),
};
vi.mock("@/platform/secrets", () => ({ keyring }));

const { moveApiKeyToKeyring, readApiKey, saveApiKey } = await import("./api-key");
const KEY = "openrouter.api_key";

describe("api key", () => {
  beforeEach(() => {
    store.clear();
    broken = false;
  });

  it("moves the key to the keyring and removes the row", async () => {
    const repos = await createMemoryRepositories();
    await repos.appSettings.set(KEY, "sk-or-1");
    await moveApiKeyToKeyring(repos);
    expect(store.get(KEY)).toBe("sk-or-1");
    expect(await repos.appSettings.get(KEY)).toBeNull();
    expect(await readApiKey(repos)).toBe("sk-or-1");
  });

  it("keeps the row when the keyring gives back another value", async () => {
    const repos = await createMemoryRepositories();
    await repos.appSettings.set(KEY, "sk-or-1");
    keyring.get.mockResolvedValueOnce("other");
    await moveApiKeyToKeyring(repos);
    expect(await repos.appSettings.get(KEY)).toBe("sk-or-1");
  });

  it("keeps the key in the database when the keyring does not work", async () => {
    const repos = await createMemoryRepositories();
    broken = true;
    await repos.appSettings.set(KEY, "sk-or-1");
    await moveApiKeyToKeyring(repos);
    expect(await repos.appSettings.get(KEY)).toBe("sk-or-1");
    await saveApiKey(repos, "sk-or-2");
    expect(await readApiKey(repos)).toBe("sk-or-2");
  });
});
