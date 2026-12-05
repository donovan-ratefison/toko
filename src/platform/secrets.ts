// The system keyring of the desktop (src-tauri/src/secrets.rs). Each call rejects when the keyring does not work.
// Null in the browser: there the secrets stay in app_setting.
import { invoke, isTauri } from "@tauri-apps/api/core";

export interface Keyring {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
  delete(name: string): Promise<void>;
}

export const keyring: Keyring | null = isTauri()
  ? {
      get: (name) => invoke<string | null>("secret_get", { name }),
      set: (name, value) => invoke("secret_set", { name, value }),
      delete: (name) => invoke("secret_delete", { name }),
    }
  : null;
