// Hello: the boards with their card count, and a form that creates a card.
// The SDK (/_sdk/toko.js) gives window.toko. See AGENTS.md.

const $ = (id) => document.getElementById(id);

function showStatus(text, isError) {
  $("status").textContent = text;
  $("status").className = isError ? "error" : "";
}

async function loadBoards() {
  try {
    const { boards } = await toko.query("boards");
    $("boards").replaceChildren(
      ...boards.map((board) => {
        const li = document.createElement("li");
        const count = document.createElement("span");
        count.textContent = `${board.cardCount} cards`;
        li.append(board.name, count);
        return li;
      }),
    );
    const selected = $("board").value;
    $("board").replaceChildren(
      ...boards.map((board) => new Option(board.isInbox ? `${board.name} (Inbox)` : board.name, board.id, board.isInbox, selected ? board.id === selected : board.isInbox)),
    );
  } catch (error) {
    $("boards").replaceChildren();
    showStatus(error.message, true);
  }
}

async function capture() {
  const body = $("text").value;
  if (body.trim() === "") return showStatus("Write a card first.", true);
  const card = { id: toko.uuid(), body, createdAt: new Date().toISOString(), boardId: $("board").value || undefined };
  try {
    const { results } = await toko.do("capture", { cards: [card] });
    const [result] = results;
    if (result.status === "error") return showStatus(result.error, true);
    showStatus(result.status === "created" ? "Card created." : "This card exists already.", false);
    $("text").value = "";
    loadBoards();
  } catch (error) {
    showStatus(error.message, true);
  }
}

// The sandbox blocks form submission: buttons use click handlers.
$("refresh").addEventListener("click", loadBoards);
$("capture").addEventListener("click", capture);
$("text").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) capture();
});

// Keep the card counts up to date.
for (const name of ["card.created", "card.deleted"]) toko.on(name, loadBoards);
toko.ready.then(loadBoards);
