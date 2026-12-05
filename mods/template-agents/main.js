// Agent view: one card per agent, with its state and the count of its unread conversations.
// Click a card (or press Enter) to open the chat of the agent. Right-click it (or press the Menu key) for more.
// Read AGENTS.md first. Its section "Recipes" has more short examples.

const main = document.getElementById("agents");
const groupBox = document.getElementById("group");
let agents = null; // A Map from the agent key to the agent. null before the first list.

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// CHANGE HERE: the content of one card. agent has name, kind, status, project, colorHex... (see "agents" in AGENTS.md).
function card(agent, unread) {
  const button = el("button", `agent ${agent.status}`);
  button.type = "button";
  button.dataset.key = toko.agentKey(agent);
  const top = el("span", "top");
  const dot = el("span", "dot");
  dot.style.background = agent.colorHex;
  top.append(dot, el("span", "name", agent.name));
  if (unread > 0) {
    const badge = el("span", "tk-badge", String(unread));
    badge.title = unread === 1 ? "1 unread conversation" : `${unread} unread conversations`;
    top.append(badge);
  }
  button.append(top, el("span", "meta", [agent.kind, agent.project].filter(Boolean).join(" · ")), el("span", "state", agent.status));
  return button;
}

function grid(list, unread) {
  const node = el("div", "grid");
  node.append(...list.map((agent) => card(agent, unread.get(toko.agentKey(agent)) ?? 0)));
  return node;
}

// Draws the page again. toko.agents.watch and toko.threads.watch call it at each change.
function render() {
  if (agents === null) return;
  if (agents.size === 0) {
    main.replaceChildren(el("p", "muted", "No agent is running."));
    return;
  }
  // The unread conversations of each agent.
  const unread = new Map();
  for (const thread of toko.threads.unread()) {
    if (thread.agent) unread.set(toko.agentKey(thread.agent), (unread.get(toko.agentKey(thread.agent)) ?? 0) + 1);
  }
  // Keep the keyboard focus on the same agent after the redraw.
  const focused = document.activeElement?.dataset?.key;
  const list = [...agents.values()];
  if (toko.store.get().groupByProject) {
    // sort() puts undefined last: the agents without a project come last.
    const projects = [...new Set(list.map((agent) => agent.project ?? undefined))].sort();
    main.replaceChildren(...projects.flatMap((project) => [
      el("h2", "", project ?? "No project"),
      grid(list.filter((agent) => (agent.project ?? undefined) === project), unread),
    ]));
  } else {
    main.replaceChildren(grid(list, unread));
  }
  if (focused) main.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}

function openChat(agent) {
  toko.chat.open(agent).catch((error) => toko.ui.toast(error.message, { error: true }));
}

// CHANGE HERE: the items of the menu. Each item: { label, icon?, danger?, disabled?, title?, onSelect }.
function showMenu(agent, x, y) {
  const canClose = toko.can("agent.close");
  toko.ui.menu(x, y, [
    { label: "Open chat", icon: "message-square", onSelect: () => openChat(agent) },
    {
      label: "Terminate agent",
      icon: "power",
      danger: true,
      disabled: !canClose,
      title: canClose ? undefined : "Add the write permission to mod.json to terminate an agent.",
      onSelect: () =>
        toko.do("agent.close", { hostId: agent.hostId, paneId: agent.paneId }).catch((error) => toko.ui.toast(error.message, { error: true })),
    },
  ]);
}

// One listener for all the cards. A button gets a click from the mouse, Enter and Space.
main.addEventListener("click", (event) => {
  const agent = agents?.get(event.target.closest(".agent")?.dataset.key);
  if (agent) openChat(agent);
});
// The contextmenu event comes from a right-click, the Menu key and Shift+F10.
main.addEventListener("contextmenu", (event) => {
  const button = event.target.closest(".agent");
  const agent = agents?.get(button?.dataset.key);
  if (!agent) return;
  event.preventDefault();
  const box = button.getBoundingClientRect();
  // A key gives no pointer position: open the menu under the card.
  showMenu(agent, event.clientX || box.left + 12, event.clientY || box.bottom - 8);
});

// The setting "Group by project", saved with the data of the mod.
groupBox.addEventListener("change", () => {
  toko.store.set({ groupByProject: groupBox.checked }).catch((error) => toko.ui.toast(error.message, { error: true }));
  render();
});
toko.store.load({ groupByProject: false }).then((settings) => {
  groupBox.checked = settings.groupByProject;
  groupBox.disabled = false;
  render();
});

toko.agents.watch((map) => {
  agents = map;
  render();
});
toko.threads.watch(render);
