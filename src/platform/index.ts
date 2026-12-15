// Platform interface (design 6): clipboard, files and storage behind one object.
import type { Settings } from "@/app/state";
import { readClipboardImage, writeClipboardImage, writeClipboardMarkdown, writeClipboardText } from "./clipboard";
import { isTauri } from "@tauri-apps/api/core";
import { openTextFile, pickFile, pickFolder, saveTextFile } from "./files";
import {
  loadLastBoardId,
  loadLibraryRobotsSeeded,
  loadOldAnswersTagged,
  loadPlaceTagsConverted,
  loadPromptTemplatesSeeded,
  loadTablesRepaired,
  loadRobotsSeeded,
  loadSettings,
  saveLastBoardId,
  saveLibraryRobotsSeeded,
  saveOldAnswersTagged,
  savePlaceTagsConverted,
  savePromptTemplatesSeeded,
  saveTablesRepaired,
  saveRobotsSeeded,
  saveSettings,
} from "./storage";
import type { HerdrTransport } from "@/domain/herdr";
import { herdrTransport } from "./herdr";
import { askDesktopPermission, notifyDesktop, publishNtfy, type NtfyMessage } from "./notifications";
import { setZoom, windowFocused } from "./window";
import { mobilePlatform, type MobilePlatform } from "./mobile";
import { modsPlatform, type ModsPlatform } from "./mods";
import { modWindowsPlatform, type ModWindowsPlatform } from "./mod-windows";
import { cardInbox } from "./card-inbox";
import type { CardInboxPlatform } from "@/domain/card-transfer";

export interface SaveFileOptions {
  defaultName: string;
  content: string;
  filterName: string;
  extension: string;
  /** Binary files to write next to the text file: path relative to its folder, in a folder whose name ends with
   * "_images" (the scope of the desktop permission). The browser download keeps the text only. */
  files?: { path: string; dataUrl: string }[];
}

export interface OpenFileOptions {
  filterName: string;
  extension: string;
}

export interface Platform {
  writeClipboardText(text: string): Promise<void>;
  /** Markdown as plain text and as HTML (formats kept on paste). */
  writeClipboardMarkdown(markdown: string): Promise<void>;
  /** Written as PNG. */
  writeClipboardImage(dataUrl: string): Promise<void>;
  /** PNG data URL of the clipboard image, or null. Null in the browser: its paste event carries the files. */
  readClipboardImage(): Promise<string | null>;
  saveTextFile(options: SaveFileOptions): Promise<boolean>;
  openTextFile(options: OpenFileOptions): Promise<string | null>;
  /** True when pickFolder and pickFile can open the system dialogs (desktop only). */
  canPickFolder: boolean;
  /** Absolute path of the chosen folder, or null when the user cancels. */
  pickFolder(defaultPath?: string): Promise<string | null>;
  /** Absolute path of the chosen file, or null when the user cancels. */
  pickFile(): Promise<string | null>;
  loadSettings(): Settings;
  saveSettings(settings: Settings): void;
  loadLastBoardId(): string | null;
  saveLastBoardId(boardId: string): void;
  loadRobotsSeeded(): boolean;
  saveRobotsSeeded(): void;
  loadLibraryRobotsSeeded(): boolean;
  saveLibraryRobotsSeeded(): void;
  loadOldAnswersTagged(): boolean;
  saveOldAnswersTagged(): void;
  loadPlaceTagsConverted(): boolean;
  savePlaceTagsConverted(): void;
  loadTablesRepaired(): boolean;
  saveTablesRepaired(): void;
  loadPromptTemplatesSeeded(): boolean;
  savePromptTemplatesSeeded(): void;
  /** Runs the herdr program (change herdr-integration). */
  herdr: HerdrTransport;
  /** Zoom of the whole interface, in percent (desktop only). */
  setZoom(percent: number): Promise<void>;
  /** H37: a notification of the operating system. Asks for the permission once. Never rejects: no permission
   * or no support does nothing. */
  notifyDesktop(title: string, body: string): Promise<void>;
  /** H37: asks for the permission of the desktop notifications now (on a click). Never rejects. */
  askDesktopPermission(): Promise<void>;
  /** H37: true when the Toko window has the focus. */
  windowFocused(): Promise<boolean>;
  /** A push on the phone through ntfy. Rejects on a network error or a status that is not 2xx. */
  publishNtfy(message: NtfyMessage): Promise<void>;
  /** The HTTPS relay for the phone (change mobile-access). */
  mobile: MobilePlatform;
  /** The view mods folder (change view-mods). */
  mods: ModsPlatform;
  /** The windows of the window mods and their Tauri events (change view-mods). */
  modWindows: ModWindowsPlatform;
  /** The local inbox of the received cards files (change card-transfer). */
  cardInbox: CardInboxPlatform;
}

export const platform: Platform = {
  writeClipboardText,
  writeClipboardMarkdown,
  writeClipboardImage,
  readClipboardImage,
  saveTextFile,
  openTextFile,
  canPickFolder: isTauri(),
  pickFolder,
  pickFile,
  loadSettings,
  saveSettings,
  loadLastBoardId,
  saveLastBoardId,
  loadRobotsSeeded,
  saveRobotsSeeded,
  loadLibraryRobotsSeeded,
  saveLibraryRobotsSeeded,
  loadOldAnswersTagged,
  saveOldAnswersTagged,
  loadPlaceTagsConverted,
  savePlaceTagsConverted,
  loadTablesRepaired,
  saveTablesRepaired,
  loadPromptTemplatesSeeded,
  savePromptTemplatesSeeded,
  herdr: herdrTransport,
  setZoom,
  notifyDesktop,
  askDesktopPermission,
  windowFocused,
  publishNtfy,
  mobile: mobilePlatform,
  mods: modsPlatform,
  modWindows: modWindowsPlatform,
  cardInbox,
};
