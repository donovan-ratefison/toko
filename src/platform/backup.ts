// The daily copy of toko.db (src-tauri/src/backup.rs), desktop only. backup_begin gives a temporary file,
// VACUUM INTO writes a consistent copy there (the WAL included), backup_end renames it and keeps the 7 most recent.
// An error never blocks the app: it goes to the console and to Settings > Data.
import { invoke, isTauri } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import { DB_URL } from "@/data/sqlite/db";
import { dayKey } from "@/domain/dates";

export interface BackupStatus {
  folder: string;
  /** The date of the most recent copy, YYYY-MM-DD. */
  latest: string | null;
}

export const backupsAvailable = isTauri();

let lastError: string | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

/** The error of the last backup, null after a copy that worked. */
export function backupError(): string | null {
  return lastError;
}

function fail(error: unknown): void {
  lastError = error instanceof Error ? error.message : String(error);
  console.error(`Toko: the backup of toko.db failed: ${lastError}`);
}

export function backupStatus(): Promise<BackupStatus> {
  return invoke<BackupStatus>("backup_status");
}

let running: Promise<BackupStatus> | null = null;

/** Makes the copy of today now, also when it exists. Rejects on an error. One copy at a time. */
export function backUpNow(): Promise<BackupStatus> {
  running ??= copyToday().finally(() => {
    running = null;
  });
  return running;
}

async function copyToday(): Promise<BackupStatus> {
  const date = dayKey(new Date());
  try {
    const temp = await invoke<string>("backup_begin", { date });
    await Database.get(DB_URL).execute("VACUUM INTO $1", [temp]);
    const status = await invoke<BackupStatus>("backup_end", { date });
    lastError = null;
    return status;
  } catch (error) {
    fail(error);
    throw error;
  }
}

async function backUpIfDue(): Promise<void> {
  let latest: string | null;
  try {
    latest = (await backupStatus()).latest;
  } catch (error) {
    fail(error);
    return;
  }
  if (latest !== dayKey(new Date())) await backUpNow().catch(() => undefined);
}

/** At the start of the desktop: a copy when today has none, then the same check each hour. */
export function startDailyBackups(): void {
  if (!backupsAvailable || timer !== null) return;
  void backUpIfDue();
  timer = setInterval(() => void backUpIfDue(), 60 * 60 * 1000);
}
