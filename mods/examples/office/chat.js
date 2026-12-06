// Office: the chat panel with the agent of a person, copied from the Aquarium and adapted. It shows the newest
// conversation of the agent, a box to send a message, the send options, the queue, the question of a blocked agent
// and the list "Feed a card". main.js gives the people (initChat) and asks for the panel width (panelSpace).

import { hash } from "./world.js";

const chatEl = document.getElementById("chat");
const chatName = document.getElementById("chat-name");
const chatMeta = document.getElementById("chat-meta");
const chatLog = document.getElementById("chat-log");
const chatInput = document.getElementById("chat-input");
const chatSend = document.getElementById("chat-send");
const chatStatus = document.getElementById("chat-status");
const chatOpen = document.getElementById("threads-open");
const questionEl = document.getElementById("chat-question");
const feedEl = document.getElementById("feed");
const feedButton = document.getElementById("feed-open");
const feedSearch = document.getElementById("feed-search");
const feedList = document.getElementById("feed-list");
const resizer = document.getElementById("chat-resize");
const optionsEl = document.getElementById("chat-options");
const chatClear = document.getElementById("chat-clear");
const queueEl = document.getElementById("chat-queue");
const queueList = document.getElementById("queue-list");

const FALLBACK = ["#f4a259", "#f2cf5b", "#4fc9b8", "#6fa8e8", "#a993e6", "#ee8fb8"];
const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

let people = new Map(); // The people of main.js, key: hostId|paneId.
let stateNames = {}; // The state texts of main.js.
let onRead = () => {}; // main.js: a conversation is now read (its sheet goes to the filing cabinet).

export function initChat(map, states, read) {
  people = map;
  stateNames = { ...states, gone: "Gone" };
  onRead = read;
}

const chat = {
  key: null, card: null, data: null, sig: "", timer: 0, sending: false, width: 0,
  ghost: null, // The agent of a conversation whose person is gone: name, kind, color.
  focus: null, // The card to show and highlight at the next render.
  question: null, qsig: "null", qtimer: 0, answering: false,
};

// The agent key of the open panel, or null.
export const chatKey = () => chat.key;
// The width that the panel takes at the right of the page (with its margin), or 0 when it is closed.
export const panelSpace = () => chat.width;

// The agent id "hostId|paneId" as the body of the actions send, question, answer, queue and agent.close.
export function target(key) {
  const split = key.indexOf("|");
  return { hostId: key.slice(0, split), paneId: key.slice(split + 1) };
}

function agentOf(key) {
  return people.get(key) ?? (key && chat.key === key ? chat.ghost : null);
}

// A blocked agent waits for an answer: the panel shows its question.
function asks(p) {
  return toko.can("question") && p?.status === "blocked";
}

export function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

// A short error for 4 s above a box { left, width, bottom } or a control. It is a toast of the SDK, moved to the
// place of the tooltip: above the point, or below it near the top edge.
export function showError(text, node) {
  const box = node.getBoundingClientRect?.() ?? node;
  const list = toko.ui.toast(text, { error: true }).parentNode;
  list.style.transform = "none";
  const { width: w, height: h } = list.getBoundingClientRect();
  const x = box.left + box.width / 2;
  let top = box.bottom - h - 14;
  if (top < 8) top = Math.min(box.bottom + 18, innerHeight - h - 8);
  Object.assign(list.style, { left: `${clamp(x - w / 2, 8, Math.max(8, innerWidth - w - 8))}px`, top: `${Math.max(8, top)}px`, bottom: "auto" });
}

// card: open this conversation, not the newest one of the agent. focus: show and highlight this card.
// ghost: the agent when its person is gone.
export function openChat(key, { card = null, focus = null, ghost = null } = {}) {
  const p = people.get(key) ?? ghost;
  if (!p) return;
  if (chat.key !== key) {
    Object.assign(chat, { key, card: null, data: null, sig: "" });
    chatLog.replaceChildren(hint("Looking for the conversation..."));
    setChatStatus("");
    chatInput.value = "";
    fitInput();
    showQuestion(null);
    showQueue([]);
    resetOptions();
    closeFeed();
  }
  if (card && card !== chat.card) Object.assign(chat, { card, data: null, sig: "" });
  if (focus) chat.sig = ""; // Render again, so that the card gets the highlight.
  Object.assign(chat, { ghost, focus });
  chatEl.style.setProperty("--agent", p.color);
  showChatHeader();
  chatEl.classList.add("open");
  chatEl.inert = false;
  document.body.classList.add("chatting");
  measurePanel();
  chatInput.focus({ preventScroll: true });
  loadChat();
  clearInterval(chat.timer);
  chat.timer = setInterval(loadChat, 4000); // loadChat also reads the queue.
  clearInterval(chat.qtimer);
  chat.qtimer = setInterval(loadQuestion, 2000);
  loadQuestion();
}

export function closeChat() {
  if (!chat.key) return;
  chat.key = null;
  chat.ghost = null;
  clearInterval(chat.timer);
  clearInterval(chat.qtimer);
  showQuestion(null);
  showQueue([]);
  closeFeed();
  chatInput.blur();
  chatEl.classList.remove("open");
  chatEl.inert = true;
  document.body.classList.remove("chatting");
  chat.width = 0;
}

export function showChatHeader() {
  const p = agentOf(chat.key);
  if (!p) return;
  chatName.textContent = p.name;
  const where = "project" in p ? p.project ?? "Lobby" : null;
  chatMeta.replaceChildren(el("span", `state ${p.state}`, stateNames[p.state] ?? p.state),
    [p.kind, where].filter(Boolean).map((part) => ` · ${part}`).join(""));
  // While the agent is blocked, the message box gives a custom answer to its question: no send options then.
  chatInput.placeholder = asks(p) ? "Answer the agent" : `Message ${p.name}`;
  optionsEl.hidden = asks(p) || !toko.can("queue");
}

function hint(text) {
  return el("p", "hint", text);
}

function setChatStatus(text, error = false) {
  chatStatus.textContent = text;
  chatStatus.classList.toggle("error", error);
}

// The conversations of Toko (toko.threads.watch), to mark read the conversation of the panel.
let threadList = [];
toko.threads.watch((list) => (threadList = list));

async function loadChat() {
  const key = chat.key;
  if (!key) return;
  loadQueue();
  try {
    // The newest conversation of the agent that is not archived (field agent of threads), so a message of the panel
    // is a reply in this conversation, not a new card.
    chat.card ??= toko.threads.of(key)?.leafCardId ?? null;
    const data = chat.card ? await toko.query("thread", { cardId: chat.card }) : null;
    if (chat.key !== key) return;
    renderChat(data);
    // The panel shows this conversation: an unread one is now read, as in the Threads view.
    const unread = data && threadList.find((t) => t.unread && shows(data, t));
    if (unread) markRead(unread);
  } catch (error) {
    if (chat.key === key) setChatStatus(error.message, true);
  }
}

// The panel shows this conversation now.
export const panelShows = (t) => Boolean(chat.key && chat.data && shows(chat.data, t));

// The panel data shows this conversation.
function shows(data, t) {
  return data.messages.some((m) => m.cardId === t.rootCardId || m.cardId === t.leafCardId);
}

// Mark a conversation read in Toko (action thread.read), once per conversation and newest card (again: try again
// after an error). The conversation then goes to the filing cabinet (onRead). On an error, fail shows the error (by
// default in the status line of the panel). Gives true when the conversation is read.
const readDone = new Set();
export async function markRead(t, again = false, fail = (text) => setChatStatus(text, true)) {
  const sig = `${t.rootCardId}|${t.leafCardId}`;
  if (readDone.has(sig) && !again) return false;
  readDone.add(sig);
  try {
    await toko.do("thread.read", { cardId: t.leafCardId });
    t.unread = false;
    onRead(t);
    return true;
  } catch (error) {
    fail(error.message);
    return false;
  }
}

function renderChat(data) {
  const p = agentOf(chat.key);
  showChatHeader();
  chat.data = data;
  const messages = (data?.messages ?? []).filter((m) => !m.draft).slice(-40);
  const last = messages.at(-1);
  const sig = JSON.stringify([messages.length, last?.cardId, last?.text.length, data?.pending]);
  if (sig === chat.sig) return;
  const first = chat.sig === "";
  chat.sig = sig;
  const atBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 60;
  const items = messages.map((m) => {
    const item = el("div", `msg ${m.side === "you" ? "you" : "agent"}`);
    item.dataset.card = m.cardId;
    const meta = el("div", "meta", `${m.side === "you" ? "You" : m.role} · ${new Date(m.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    const body = document.createElement("div");
    body.innerHTML = markdown(m.text); // markdown() escapes the text first.
    item.append(meta, body);
    return item;
  });
  if (data?.pending) {
    const typing = el("div", "msg agent typing");
    typing.innerHTML = "<i></i><i></i><i></i>";
    typing.append(`${p?.name ?? "The agent"} is on it`);
    items.push(typing);
  }
  if (!items.length) items.push(hint(`No conversation with ${p?.name ?? "this agent"} yet. Write the first message.`));
  chatLog.replaceChildren(...items);
  // The card to show: scroll to it and highlight it for 2 s.
  const focus = items.find((item) => chat.focus && item.dataset.card === chat.focus);
  chat.focus = null;
  if (focus) {
    focus.classList.add("focus");
    focus.scrollIntoView({ block: "center", behavior: CALM ? "auto" : "smooth" });
    setTimeout(() => focus.classList.remove("focus"), 2000);
  } else if (first || atBottom) chatLog.scrollTop = chatLog.scrollHeight;
}

async function sendChat() {
  const text = chatInput.value.trim();
  const key = chat.key;
  if (!text || !key || chat.sending) return;
  const asking = asks(people.get(key));
  const queueApi = toko.can("queue");
  // The send options: clear the context first, and When idle or At a time. An older Toko has none.
  const at = asking || !queueApi ? null : sendWhen.read();
  if (at === undefined) return setChatStatus("Choose a time.", true);
  const options = queueApi ? { clearFirst: chatClear.checked, ...(at && { at }) } : {};
  chat.sending = true;
  chatSend.disabled = true;
  setChatStatus("Sending...");
  try {
    let done;
    if (asking) {
      // A custom answer to the question of the blocked agent.
      await toko.do("answer", { ...target(key), text });
      setTimeout(loadQuestion, 600);
      done = "Answer sent.";
    } else {
      const replyTo = chat.data?.replyTo;
      let answer;
      if (replyTo) {
        // A reply in the conversation of the panel.
        answer = await toko.do("reply", { id: toko.uuid(), afterCardId: replyTo.cardId, body: text, ...options });
      } else if (toko.can("message")) {
        // No conversation in the panel: Toko continues the conversation of the agent, or makes a new card.
        answer = await toko.message(key, text, options);
      } else {
        // An older Toko: a new card, queued on this agent.
        const id = toko.uuid();
        const card = { id, body: text, createdAt: new Date().toISOString(), target: target(key), ...options };
        const { results } = await toko.do("capture", { cards: [card] });
        if (results[0].status === "error") throw new Error(results[0].error);
        answer = { cardId: id, queued: results[0].queued };
      }
      chat.card = answer.cardId;
      done = !answer.queued ? "Saved." : queueApi ? "Queued. Change it in Queued." : `Sent. ${agentOf(key)?.name ?? "The agent"} gets it when it is idle.`;
    }
    if (chat.key === key) {
      chatInput.value = "";
      fitInput();
      resetOptions();
      setChatStatus(done);
    }
    await loadChat();
  } catch (error) {
    if (chat.key === key) setChatStatus(error.message, true);
  } finally {
    chat.sending = false;
    chatSend.disabled = !chatInput.value.trim();
  }
}

function fitInput() {
  chatInput.style.height = "auto";
  chatInput.style.height = `${chatInput.scrollHeight}px`;
  chatSend.disabled = chat.sending || !chatInput.value.trim();
}

// When idle, or At a time: two radios and a time field. at: the ISO date to show, or null for When idle. read() gives
// null for When idle, else the ISO date of the time: today, or tomorrow when this time is past. It gives undefined
// when At has no time. The time of At starts at the next full hour.
let pickers = 0;
function whenPicker(at = null) {
  const name = `when-${++pickers}`;
  const box = el("span", "when");
  const radio = (text, checked) => {
    const input = el("input");
    Object.assign(input, { type: "radio", name, checked });
    const label = el("label");
    label.append(input, text);
    box.append(label);
    return input;
  };
  const idle = radio("When idle", !at);
  const timed = radio("At", Boolean(at));
  const time = el("input");
  time.type = "time";
  time.setAttribute("aria-label", "Send time");
  box.append(time);
  const hhmm = (date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  const reset = (value) => {
    idle.checked = !value;
    timed.checked = Boolean(value);
    time.value = value ? hhmm(new Date(value)) : "";
  };
  reset(at);
  time.addEventListener("input", () => (timed.checked = true));
  timed.addEventListener("change", () => {
    if (time.value) return;
    const next = new Date();
    next.setHours(next.getHours() + 1, 0);
    time.value = hhmm(next);
  });
  const read = () => {
    if (idle.checked) return null;
    if (!time.value) return undefined;
    const [hours, minutes] = time.value.split(":").map(Number);
    const when = new Date();
    when.setHours(hours, minutes, 0, 0);
    if (when <= new Date()) when.setDate(when.getDate() + 1);
    return when.toISOString();
  };
  return { box, read, reset };
}

// The send options under the message box: "Clear context" and When idle / At. A send or another agent resets them.
const sendWhen = whenPicker();
optionsEl.append(sendWhen.box);

function resetOptions() {
  chatClear.checked = false;
  sendWhen.reset(null);
}

// The queue of the agent of the panel (action queue): the sends that wait, in order, without the send that runs. It is
// read with the chat, every 4 s and just after a send. Each row changes its send (actions queue.edit, queue.now and
// queue.cancel), then reads the queue again. An older Toko has no queue.
async function loadQueue() {
  const key = chat.key;
  let sends = [];
  if (toko.can("queue") && people.has(key)) {
    try {
      ({ sends } = await toko.query("queue", target(key)));
    } catch (error) {
      return chat.key === key && setChatStatus(error.message, true);
    }
  }
  if (chat.key === key) showQueue(sends);
}

const ICON_X = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

// Build the rows again only on a change, so that an open time editor stays.
function showQueue(sends) {
  const sig = JSON.stringify(sends);
  if (sig === queueEl.dataset.sig) return;
  queueEl.dataset.sig = sig;
  queueEl.hidden = !sends.length;
  queueEl.querySelector("summary").textContent = `Queued (${sends.length})`;
  queueList.replaceChildren(...sends.map(queueRow));
}

// One queued send: its title, then Clear, its time (a click opens the time editor), Send now and Cancel.
function queueRow(send) {
  const row = el("li", "q-send");
  const at = send.scheduleMode === "time" && send.scheduledAt ? send.scheduledAt : null;
  const button = (text, title, action) => {
    const node = el("button", "chip", text);
    node.type = "button";
    node.title = title;
    node.addEventListener("click", action);
    return node;
  };
  const acts = el("div", "q-acts");
  if (send.canClear) {
    const clear = button("Clear", "Clear the context before this send", () => queueDo(row, { sendId: send.id, clearFirst: !send.clearFirst }));
    clear.setAttribute("aria-pressed", String(send.clearFirst));
    acts.append(clear);
  }
  let editor = null;
  const when = button(at ? `At ${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "When idle",
    at ? `${new Date(at).toLocaleString()}. Click to change.` : "Click to change when it is sent.", () => {
      when.setAttribute("aria-expanded", String(!editor));
      if (editor) {
        editor.remove();
        editor = null;
        return;
      }
      const pick = whenPicker(at);
      const saveTime = button("Save", "Save the new time", async () => {
        const value = pick.read();
        if (value === undefined) return setChatStatus("Choose a time.", true);
        if (await queueDo(row, { sendId: send.id, at: value }) && editor) when.click();
      });
      editor = el("div", "q-edit");
      editor.append(pick.box, saveTime);
      row.append(editor);
      pick.box.querySelector("input:checked").focus();
    });
  when.setAttribute("aria-expanded", "false");
  const cancel = button("", "Cancel this send", () => queueDo(row, { sendId: send.id }, "queue.cancel"));
  cancel.className = "ghost";
  cancel.innerHTML = ICON_X;
  cancel.setAttribute("aria-label", "Cancel this send");
  acts.append(when, el("span", "grow"), button("Send now", "Send it now", () => queueDo(row, { sendId: send.id }, "queue.now")), cancel);
  row.append(el("span", "title", send.title || "Untitled"), acts);
  return row;
}

async function queueDo(row, body, action = "queue.edit") {
  const key = chat.key;
  row.inert = true;
  let done = true;
  try {
    await toko.do(action, body);
  } catch (error) {
    done = false;
    if (chat.key === key) setChatStatus(error.message, true);
  }
  row.inert = false;
  await loadQueue();
  return done;
}

// Quick answers: the question of a blocked agent (action question), every 2 s while its panel is open.

async function loadQuestion() {
  const key = chat.key;
  let question = null;
  if (key && asks(people.get(key))) {
    try {
      ({ question } = await toko.query("question", target(key)));
    } catch (error) {
      question = chat.question;
      if (chat.key === key) setChatStatus(error.message, true);
    }
  }
  if (chat.key !== key) return;
  showQuestion(question);
  showChatHeader();
}

const ICON_CHECK = '<svg class="icon" viewBox="0 0 24 24" role="img" aria-label="Answered"><path d="M20 6 9 17l-5-5"/></svg>';

function showQuestion(q) {
  const sig = JSON.stringify(q);
  if (sig === chat.qsig) return;
  chat.qsig = sig;
  chat.question = q;
  questionEl.hidden = !q;
  if (!q) return questionEl.replaceChildren();
  const nodes = [el("p", "q-head", "Waiting for your answer")];
  if (q.tabs.length) {
    const tabs = el("div", "q-tabs");
    for (const tab of q.tabs) {
      const chip = el("span", tab.active ? "chip active" : "chip");
      if (tab.done) chip.innerHTML = ICON_CHECK;
      chip.append(tab.label);
      tabs.append(chip);
    }
    nodes.push(tabs);
  }
  if (q.text) nodes.push(el("p", "q-text", q.text));
  for (const option of q.options) {
    const button = el("button", option.selected ? "q-opt selected" : "q-opt");
    button.type = "button";
    button.disabled = chat.answering;
    button.append(el("span", "key", option.key), el("span", "label", option.label));
    if (option.description) button.append(el("span", "desc", option.description));
    button.addEventListener("click", () => answerOption(option));
    nodes.push(button);
  }
  if (!q.options.length) nodes.push(el("pre", "q-screen", q.screen));
  questionEl.replaceChildren(...nodes);
}

async function answerOption(option) {
  const key = chat.key;
  if (!key || chat.answering) return;
  if (option.key === chat.question?.typeKey) {
    // This option opens a text field: the custom answer of the message box goes in it.
    chatInput.focus();
    return setChatStatus("Type your answer, then press Enter.");
  }
  chat.answering = true;
  lockQuestion();
  setChatStatus("Sending the answer...");
  try {
    await toko.do("answer", { ...target(key), key: option.key });
    if (chat.key === key) setChatStatus(`Answered: ${option.label}`);
  } catch (error) {
    if (chat.key === key) setChatStatus(error.message, true);
  } finally {
    chat.answering = false;
    lockQuestion();
    setTimeout(loadQuestion, 600);
  }
}

function lockQuestion() {
  for (const button of questionEl.querySelectorAll("button")) button.disabled = chat.answering;
}

// Feed a card: a list of the newest cards (actions boards and cards). A click queues the card on the agent of the
// panel (action send).

let feedCards = [];

async function openFeed() {
  feedEl.hidden = false;
  feedButton.setAttribute("aria-expanded", "true");
  feedSearch.value = "";
  feedList.replaceChildren(el("li", "hint", "Loading the cards..."));
  feedSearch.focus();
  try {
    const [{ boards }, { cards }] = await Promise.all([toko.query("boards"), toko.query("cards", { limit: 100 })]);
    const names = new Map(boards.map((board) => [board.id, board.name]));
    feedCards = cards.map((card) => ({ ...card, board: card.boardIds.map((id) => names.get(id)).filter(Boolean).join(", ") }));
    showFeed();
  } catch (error) {
    feedList.replaceChildren(el("li", "hint", error.message));
  }
}

function closeFeed() {
  feedEl.hidden = true;
  feedButton.setAttribute("aria-expanded", "false");
}

// The cards come newest first. The search keeps the cards whose title has the text; the list shows at most 50.
function showFeed() {
  const text = feedSearch.value.trim().toLowerCase();
  const shown = feedCards.filter((card) => card.title.toLowerCase().includes(text)).slice(0, 50);
  if (!shown.length) return feedList.replaceChildren(el("li", "hint", feedCards.length ? "No card matches." : "No card yet."));
  feedList.replaceChildren(...shown.map((card) => {
    const button = el("button");
    button.type = "button";
    const day = new Date(card.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" });
    button.append(el("span", "title", card.title || "Untitled"), el("span", "sub", [card.board, day].filter(Boolean).join(" · ")));
    button.addEventListener("click", () => feedCard(card));
    const item = el("li");
    item.append(button);
    return item;
  }));
}

async function feedCard(card) {
  const key = chat.key;
  if (!key) return;
  const lock = (on) => feedList.querySelectorAll("button").forEach((button) => (button.disabled = on));
  lock(true);
  setChatStatus("Sending the card...");
  try {
    await toko.do("send", { cardId: card.id, ...target(key) });
    closeFeed();
    if (chat.key !== key) return;
    loadQueue();
    setChatStatus(`Card queued. ${agentOf(key)?.name ?? "The agent"} gets it when it is idle.`);
  } catch (error) {
    lock(false);
    if (chat.key === key) setChatStatus(error.message, true);
  }
}

// The panel width: drag the handle on the left edge, or use the arrow keys on it. Double click: the default width.
// The width is in the saved data (panelWidth).
const PANEL_MIN = 320;
const panelMax = () => Math.max(PANEL_MIN, Math.min(720, innerWidth * 0.7));
let panelWidth = null; // null: the default width of the style sheet.

export function setPanelWidth(value) {
  panelWidth = value === null ? null : Math.round(clamp(value, PANEL_MIN, panelMax()));
  if (panelWidth === null) document.documentElement.style.removeProperty("--panel");
  else document.documentElement.style.setProperty("--panel", `min(${panelWidth}px, calc(100vw - 24px))`);
  measurePanel();
}

function measurePanel() {
  const now = Math.round(chatEl.getBoundingClientRect().width);
  resizer.setAttribute("aria-valuenow", now);
  resizer.setAttribute("aria-valuemax", Math.round(panelMax()));
  if (chat.key) chat.width = now + 12;
}

// toko.store saves 300 ms after the last change.
function keepWidth() {
  if (toko.store.get().panelWidth !== panelWidth) toko.store.set({ panelWidth }).catch((error) => setChatStatus(error.message, true));
}

resizer.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  resizer.setPointerCapture(event.pointerId);
  document.body.classList.add("resizing");
});
resizer.addEventListener("pointermove", (event) => {
  if (resizer.hasPointerCapture(event.pointerId)) setPanelWidth(innerWidth - 12 - event.clientX);
});
resizer.addEventListener("lostpointercapture", () => {
  document.body.classList.remove("resizing");
  keepWidth();
});
resizer.addEventListener("dblclick", () => {
  setPanelWidth(null);
  keepWidth();
});
resizer.addEventListener("keydown", (event) => {
  const step = { ArrowLeft: 16, ArrowRight: -16 }[event.key];
  if (!step) return;
  event.preventDefault();
  setPanelWidth(chatEl.getBoundingClientRect().width + step);
  keepWidth();
});
window.addEventListener("resize", measurePanel);

chatInput.addEventListener("input", fitInput);
chatInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendChat();
  }
});
chatSend.addEventListener("click", sendChat);
document.getElementById("panel-close").addEventListener("click", closeChat);
chatOpen.addEventListener("click", async () => {
  if (!chat.card) return setChatStatus("There is no conversation to open yet.");
  try {
    await toko.do("open", { cardId: chat.card });
  } catch (error) {
    setChatStatus(error.message, true);
  }
});
feedButton.addEventListener("click", () => (feedEl.hidden ? openFeed() : closeFeed()));
feedSearch.addEventListener("input", showFeed);
document.addEventListener("pointerdown", (event) => {
  if (!feedEl.hidden && !event.target.closest?.("#feed, #feed-open")) closeFeed();
});
// Esc in the panel closes the list of cards first, then the time editor of a queued send, then the panel. It also
// works in the text fields, where toko.ui.key does not look. An open menu of the SDK takes Esc first
// (defaultPrevented).
chatEl.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  if (!feedEl.hidden) {
    closeFeed();
    return feedButton.focus();
  }
  const edit = event.target.closest?.(".q-edit");
  if (edit) {
    const toggle = edit.parentNode.querySelector("[aria-expanded]");
    toggle.click();
    return toggle.focus();
  }
  closeChat();
});
// Esc out of the panel: the list of cards closes, then the panel.
toko.ui.key("Escape", () => {
  if (!feedEl.hidden) closeFeed();
  else closeChat();
});
// A digit answers the question of the blocked agent with this option, when the focus is not in a text field.
document.addEventListener("keydown", (event) => {
  if (event.target.closest?.("textarea, input") || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  const option = chat.question?.options.find((o) => o.key === event.key);
  if (option) answerOption(option);
});

// A small Markdown renderer: code blocks, inline code, bold, italic, headings and lists. It escapes the text first,
// so the HTML that it gives has only these tags. Not toko.markdown: it gives h1 to h6 and links, and the style of the
// panel has rules for h4 only and no style for links.
function markdown(text) {
  const escape = (value) => value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const inline = (value) => escape(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const out = [];
  let para = [];
  let list = null;
  let code = null;
  const closePara = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of text.split("\n")) {
    if (code) {
      if (/^\s*```/.test(line)) {
        out.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
        code = null;
      } else code.push(line);
      continue;
    }
    if (/^\s*```/.test(line)) {
      closePara();
      closeList();
      code = [];
      continue;
    }
    const item = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.*)$/);
    if (item) {
      closePara();
      const kind = item[1] ? "ul" : "ol";
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline(item[2])}</li>`);
      continue;
    }
    closeList();
    const head = line.match(/^#{1,6}\s+(.*)$/);
    if (head) {
      closePara();
      out.push(`<h4>${inline(head[1])}</h4>`);
    } else if (!line.trim()) closePara();
    else para.push(line);
  }
  if (code) out.push(`<pre><code>${escape(code.join("\n"))}</code></pre>`);
  closePara();
  closeList();
  return out.join("");
}

// Open the panel on a conversation and show its newest card. When the person of the agent is gone, the panel still
// opens on this conversation. label, kind: the agent of a conversation of the filing cabinet.
export function openThread(t, label = null, kind = null) {
  const key = t.agent ? toko.agentKey(t.agent) : null;
  const name = people.get(key)?.name ?? t.agentLabel ?? label ?? "Agent";
  const ghost = { name, kind, color: FALLBACK[hash(name) % FALLBACK.length], state: "gone" };
  openChat(key ?? `?|${t.rootCardId}`, { card: t.leafCardId, focus: t.leafCardId, ghost });
}
