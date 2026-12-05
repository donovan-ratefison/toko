// The OpenRouter key. On the desktop it is in the system keyring. Without a working keyring, and in the
// browser, it is in the app_setting table. A row in app_setting is always the most recent key: a save to the
// keyring removes the row. Never put the key in a log or an error text.
import type { Repositories } from "@/data/repositories";
import { keyring } from "@/platform/secrets";

const OPENROUTER_KEY_SETTING = "openrouter.api_key";

/** The key in the keyring, null when it has none, undefined when the keyring does not work or is absent. */
async function fromKeyring(): Promise<string | null | undefined> {
  if (keyring === null) return undefined;
  try {
    return await keyring.get(OPENROUTER_KEY_SETTING);
  } catch {
    return undefined;
  }
}

/** True when the keyring stores the key. */
async function toKeyring(value: string): Promise<boolean> {
  if (keyring === null) return false;
  try {
    await keyring.set(OPENROUTER_KEY_SETTING, value);
    return true;
  } catch {
    return false;
  }
}

export async function readApiKey(repos: Repositories): Promise<string | null> {
  return (await repos.appSettings.get(OPENROUTER_KEY_SETTING)) ?? (await fromKeyring()) ?? null;
}

export async function saveApiKey(repos: Repositories, value: string): Promise<void> {
  if (await toKeyring(value)) await repos.appSettings.delete(OPENROUTER_KEY_SETTING);
  else await repos.appSettings.set(OPENROUTER_KEY_SETTING, value);
}

export async function clearApiKey(repos: Repositories): Promise<void> {
  await keyring?.delete(OPENROUTER_KEY_SETTING).catch(() => undefined);
  await repos.appSettings.delete(OPENROUTER_KEY_SETTING);
}

/** True on the desktop when the system keyring does not work: the key stays in the database. */
export async function keyringMissing(): Promise<boolean> {
  return keyring !== null && (await fromKeyring()) === undefined;
}

/** At the start of the desktop: moves a key of app_setting to the keyring. The row goes only when the keyring
 * gives back the same value. Never rejects. */
export async function moveApiKeyToKeyring(repos: Repositories): Promise<void> {
  try {
    if (keyring === null) return;
    const stored = await repos.appSettings.get(OPENROUTER_KEY_SETTING);
    if (stored === null || !(await toKeyring(stored))) return;
    if ((await fromKeyring()) === stored) await repos.appSettings.delete(OPENROUTER_KEY_SETTING);
  } catch {
    // The key stays where it is.
  }
}
