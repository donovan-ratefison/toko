// Office: the forms "Hire" (start an agent, action agent.start) and "Rename" (action agent.rename), in popovers of
// main.js, and the hosts of Toko (action hosts) with a cache of 30 s. The forms have the card look of the mod
// (style.css, class form) with a stripe in the accent color of the room or in the agent color.

import { el } from "./chat.js";

const HOSTS_MS = 30000;
const cache = { at: -Infinity, list: [], wait: null };

// The hosts where Toko can start an agent: [{ hostId, label, live, canRename, kinds, recentFolders }]. A read in the
// last 30 s gives the same list.
export function hosts() {
  if (performance.now() - cache.at < HOSTS_MS) return Promise.resolve(cache.list);
  cache.wait ??= toko.query("hosts").then(
    (answer) => {
      Object.assign(cache, { at: performance.now(), list: answer?.hosts ?? [], wait: null });
      return cache.list;
    },
    (error) => {
      cache.wait = null;
      throw error;
    },
  );
  return cache.wait;
}

// The host of the last read, or undefined.
export const hostOf = (hostId) => cache.list.find((h) => h.hostId === hostId);

// An older Toko has no hosts and no agent.start: no door or free desk hires.
export const canHire = () => toko.can("hosts") && toko.can("agent.start");

// The name rule of Toko (validAgentName): 1 to 40 letters, digits, dots, dashes or underscores, no dash first.
export function nameError(name) {
  if (!name) return "Enter a name.";
  if (name.length > 40) return "Use at most 40 characters.";
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return "Use letters, digits, dot, dash or underscore.";
  if (name.startsWith("-")) return "Do not start the name with a dash.";
  return "";
}

// The first free name "<base>-<n>", n from 2, that is not in names. The base keeps only the characters of the rule.
export function freeName(base, names) {
  const stem = base.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+/, "").slice(0, 36) || "agent";
  let n = 2;
  while (names.has(`${stem}-${n}`)) n++;
  return `${stem}-${n}`;
}

// A text field with its label and its error line. Returns { label, input, error, check }.
function field(id, text, value, rule) {
  const label = el("label", "field", text);
  label.htmlFor = id;
  const input = el("input");
  Object.assign(input, { id, type: "text", value, autocomplete: "off", spellcheck: false });
  const error = el("p", "error");
  error.id = `${id}-error`;
  input.setAttribute("aria-describedby", error.id);
  const check = () => {
    error.textContent = rule(input.value.trim());
    input.setAttribute("aria-invalid", String(Boolean(error.textContent)));
    return !error.textContent;
  };
  input.addEventListener("input", check);
  return { label, input, error, check };
}

// The form: a head with a stripe and the title, the fields, an error line, and the buttons Cancel and the main one.
// submit(): a promise; while it runs the main button is off and shows busy. An error shows in the form, which stays
// open. off: a text that turns the main button off (a host that Toko cannot reach).
function form({ title, color, fields, main, busy, off = "", submit, cancel, valid }) {
  const node = el("form", "form");
  node.noValidate = true;
  node.style.setProperty("--agent", color);
  const head = el("div", "head");
  head.append(el("span", "stripe"), el("h3", "", title));
  const status = el("p", "error status", off);
  status.setAttribute("role", "alert");
  const cancelButton = el("button", "btn", "Cancel");
  cancelButton.type = "button";
  cancelButton.title = "Cancel (Esc)";
  cancelButton.addEventListener("click", cancel);
  const mainButton = el("button", "btn primary", main);
  mainButton.type = "submit";
  mainButton.title = `${main} (Enter)`;
  mainButton.disabled = Boolean(off);
  const actions = el("div", "actions");
  actions.append(cancelButton, mainButton);
  node.append(head, ...fields, status, actions);
  let running = false;
  node.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (running || off || !valid()) return;
    running = true;
    mainButton.disabled = true;
    mainButton.textContent = busy;
    status.textContent = "";
    try {
      await submit();
    } catch (error) {
      status.textContent = error.message;
      mainButton.disabled = false;
      mainButton.textContent = main;
    }
    running = false;
  });
  return node;
}

// Hire: { title, color, name, kinds, kind, folder, folders, off, submit({ name, kind, folder }), cancel }. folders:
// the recent folders under the folder field (a click fills the field). Returns { node, first }: first is the name
// field, for the focus.
export function hireForm({ title, color, name, kinds, kind, folder, folders, off, submit, cancel }) {
  const nameField = field("hire-name", "Name", name, nameError);
  const folderField = field("hire-folder", "Folder", folder, (value) => (value ? "" : "Enter a folder."));
  folderField.input.placeholder = "/home/me/dev/project";
  // The agent program: a list, as Toko has about 20 kinds. Each option shows the full name of its command.
  const kindLabel = el("label", "field", "Agent");
  kindLabel.htmlFor = "hire-kind";
  const kindSelect = el("select");
  kindSelect.id = "hire-kind";
  kindSelect.title = "The program that runs the agent";
  for (const k of kinds) kindSelect.append(new Option(k, k, false, k === kind));
  const fields = [nameField.label, nameField.input, nameField.error, kindLabel, kindSelect, folderField.label, folderField.input, folderField.error];
  if (folders.length) {
    const list = el("div", "folders");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "Recent folders");
    for (const path of folders) {
      const row = el("button", "tk-row", path);
      row.type = "button";
      row.title = path;
      row.addEventListener("click", () => {
        folderField.input.value = path;
        folderField.check();
        folderField.input.focus();
      });
      list.append(row);
    }
    fields.push(list);
  }
  const node = form({
    title, color, fields, main: "Hire", busy: "Hiring...", off, cancel,
    valid: () => [nameField.check(), folderField.check()].every(Boolean),
    submit: () => submit({
      name: nameField.input.value.trim(), folder: folderField.input.value.trim(),
      kind: kindSelect.value || kind,
    }),
  });
  return { node, first: nameField.input };
}

// Rename: { name, color, submit(name), cancel }. Returns { node, first }: first is the name field.
export function renameForm({ name, color, submit, cancel }) {
  const nameField = field("rename-name", "New name", name, nameError);
  const node = form({
    title: `Rename ${name}`, color, fields: [nameField.label, nameField.input, nameField.error], main: "Rename", busy: "Renaming...",
    cancel, valid: nameField.check, submit: () => submit(nameField.input.value.trim()),
  });
  return { node, first: nameField.input };
}
