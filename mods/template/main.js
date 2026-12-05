// New mod: a live list of the agents and their states.
// Read AGENTS.md first: it lists the SDK, the events and the actions. Its section "Recipes" has short examples.

const list = document.getElementById("agents");

// START HERE: this function draws the page from the live agents.
// Change it to show the agents in your own way.
function render(agents) {
  if (agents.size === 0) {
    const empty = document.createElement("li");
    empty.className = "muted";
    empty.textContent = "No agent is running.";
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(
    ...[...agents.values()].map((agent) => {
      const row = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = `${agent.name} (${agent.hostLabel})`;
      const state = document.createElement("span");
      state.className = `state ${agent.status}`;
      state.textContent = agent.status;
      row.append(name, state);
      return row;
    }),
  );
}

// toko.agents.watch calls render with a Map of the agents (key: "hostId|paneId"), then at each change.
toko.agents.watch(render);

// Other events you can use: "agent.state", "agent.done", "card.created", "card.updated",
// "card.deleted", "board.opened", "theme", "command". Example:
// toko.on("agent.done", ({ name }) => toko.log(`${name} is done`));
