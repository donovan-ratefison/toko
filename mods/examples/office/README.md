# Office

A view mod. The agents of Toko are people in office buildings, one building per machine. Each project is a room. You pan and zoom the buildings like the map of a video game.

Each building is a flat illustration of a cutaway: you see inside the rooms from the front, like a doll house. Soft rounded shapes with a thin outline, soft shadows, slow and small motion. The look follows the Toko theme: day in light mode, evening in dark mode (darker walls, ceiling lamps on with a warm cone of light, a night sky with still stars in the windows, stronger laptop glows).

## Buildings

- One building per machine of the agents (field `hostId`). The building of this computer is always there, also with no agent, and it is the first at the left. The buildings of the other machines follow, sorted by name (field `hostLabel`, case does not matter).
- The buildings stand side by side on the same ground, 360 wu apart, with trees between them and a path to the entrance of each one.
- Each building is complete: its own lobby, one room per project of its agents. A project with agents on two machines has a room in each building, with the same look. The lobby of each machine has its own look.
- A roof sign on each building shows the name of its machine (`hostLabel`, "This computer" for this computer). In the evening its letters light up. Its text stays at least 16 px on the screen, so you can read it when you see all the buildings. Hover it: the machine, its count of agents, working agents and agents that wait for you.
- A network cable hangs between the roofs of two neighbor buildings, from a small network box with a green LED on each roof. While an agent of one of the two buildings works, a soft blue light runs along the cable, left to right and back (about 3 s per way). With "reduce motion", no light runs.

## The building

- The ground floor is the **Lobby**. It is always there. The agents without a project work there. It has a double glass entrance in the middle, a reception counter with a mail tray, a task shelf with a filing cabinet, big plants, wide windows, a bench, and a lounge with a sofa. Each decor item shows one time in the lobby. It has desks only when it has agents.
- One room per project, sorted by name, on the floors above the lobby, in at most 3 columns. The project of an agent is the field `project` of its agent (the last folder of its working folder, else the workspace part of its place).
- A room has, from left to right: the door with the project sign above it, the task shelf with a filing cabinet under it, one desk per agent (at least 2), a lounge with a wall TV and a game console, beanbags or a small sofa and a rug, then decor. Each room has its own wall color, floor (wood or carpet) and decor (windows, a wall clock with the local time, frames and posters, a bookshelf, a coffee machine or a water cooler, plants, a floor lamp). The decor comes from the project name, so a room keeps its look between starts.
- Outside: a flat roof with a low parapet, a few plants and the roof sign, the sky (slow clouds in the day, a moon and stars in the evening), the grass, a path to the entrance and a few trees.
- An agent keeps its desk while it is in the list. A new agent takes the first free desk of its room. A desk without an agent shows a closed laptop and a pushed-in chair. Click it to hire an agent (see "Hire an agent").

## The people

One person per agent: a shirt in the agent color, a skin tone, a hair style and a hair color from the agent name. People breathe slowly and blink every 3 to 6 s.

- `working`: at the desk, hands on the keyboard with small typing moves. The laptop lid glows warm white and lights the face. From time to time, a sip from a mug.
- `blocked` (and `failed`): at the desk, one arm up, the hand waves slowly. An amber "?" bubble with a soft pulse. The lid glows soft red.
- `idle`: lies on the rug of the lounge, arms under the head. From time to time a small "Yawn" bubble. After 3 minutes, a slow "z z z" rises.
- `done`: sits on a beanbag or the sofa (one seat per done agent), faces the TV and plays a small game (colored blocks, a ball, a paddle) with a game pad on a cable.
- `unknown`: at the desk, the lid is dark, a gray "..." bubble, the person is a little transparent (70 %).
- The back of each open laptop lid shows the logo of the agent kind: an asterisk for `claude`, "π" for `pi`, a ring with a dot for `codex`, else the first letter of the kind in a circle.
- From zoom 0.9, a name tag under each desk shows the agent name, with a stripe in the agent color.
- Under zoom 0.9, a label above each person shows the agent name. The label is in the agent color, with a dark outline and a small tip that points to the person. Its text is white or dark, for contrast. It keeps the same size on the screen (text 12 px, height 18 px, at most 84 px wide; a longer name ends with "…"). It is above the head, or above the bubble ("?", "...", "Yawn", "z z z"). A blocked agent has a red dot before its name. The label of a person that goes home shows at 50 %, the label of an `unknown` agent at 70 %. The label of the selected person has a white outline. When a label overlaps a room sign, it moves to the right of the sign. When a label overlaps a label at its left, it goes up one step. A label that moved has a thin line to the head. The labels show above all the rooms. Click, right-click or hover a label: the same as on its person.
- The room sign shows the project name in bold, a stripe in the accent color of the room, a green dot with the count of working agents and a red dot with the count of blocked agents. Under zoom 0.9, the sign grows, so that its text stays at least 15 px on the screen, and it rises to the ceiling of the room. It stays inside the room.
- The task shelf next to the door is an open wall shelf with 2 boards. One folder stands on it per queued send of the agents of the room (at most 12), in the color of the agent. With no queued send, the shelf has only a small plant and two books.
- The filing cabinet under the task shelf (one per room, the lobby too) is a small metal cabinet with 2 drawers. When conversations were read today, its top drawer is a little open and papers peek out.
- Hover a person: its name, kind and project, place and host, and state. Hover a room sign: the project and its counts. Hover a roof sign: the machine and its counts.
- The selected person (its chat panel is open) has a soft halo in its own color that breathes slowly.

## Life in the office

- A change of state moves the person. It stands up from its desk (or gets up from the rug or the seat), walks to the spot of its new state at about 110 wu/s, then sits at the desk, lies on the rug or sits on a seat. While it walks, you see it from the side, it faces the walk direction, and its legs and arms swing. A walking person has the same head, hair, skin and shirt as in its other poses.
- `agent.done` (an agent goes from `working` to `idle` or `done`): before it walks to the lounge, the person stands and stretches the arms up once (about 1 s).
- A new agent comes in by the door of its room: the door opens, the person comes in, the door closes, and the person walks to its desk. In the lobby, the glass doors of the entrance slide open. At the start of the mod, the people show at their spots at once.
- A gone agent (not in the agents list any more) walks out by the door of its room, then goes. On its way out, you cannot click it, and its tooltip says "Going home...".
- A queued send starts (the field `queued` of the agent goes down): the person walks to the task shelf of its room, takes a folder in its color, walks back to its desk and sits. The folder stays on the shelf until the person takes it, then shows in its hand until it sits.
- With the system setting "reduce motion", people do not walk: they fade out and fade in at the new spot (300 ms). There is no stretch and no shelf trip.

## Unread conversations and the filing cabinets

- Each unread conversation of Toko is a sheet of paper (`toko.threads.watch`, fields `unread` and `agent`), at most 40, the newest. Toko keeps the unread state, so the sheets stay after a restart.
- A sheet lies on the desk of the agent of its conversation, left of the laptop: a small stack of at most 3 sheets, each a little rotated, with a round badge and the count when there are more. The desk item of this desk (a plant or papers) does not show under the sheets. The sheets of a conversation whose agent is gone lie in the mail tray on the reception counter of the lobby of this computer.
- Hover a stack: the agent, its kind and place, the time of the last message, the title and the last text of the newest conversation of the stack, and "N unread" when the stack has more.
- Click a stack: the chat panel opens on its newest unread conversation (the panel scrolls to the newest card and highlights it for 2 s), the office marks it read (action `thread.read`), and its sheet flies in an arc (about 1 s) into the filing cabinet of the room. If the panel covers the stack, the view glides as for a person. If the read fails, the sheet stays and the status line of the panel shows the error.
- A conversation that you read in another place (for example the Threads view of Toko), or that the chat panel shows, also sends its sheet to the filing cabinet. A sheet that goes for another reason (the conversation is archived or too old) fades.
- The filing cabinets keep one shared list: the conversations read today.
  - Hover a cabinet: "Read today: N conversations. Click to see them.", or "Read papers go here." when it is empty.
  - Click a cabinet: a popover "Read today" above the cabinet, the newest at the top. Each row has a dot in the agent color, the agent, the title of the conversation and the time of the read. Click a row: the chat panel opens on this conversation; it stays in the cabinet. Empty: "No conversation read today." `Esc`, a click on the cabinet or a click outside closes the list.
  - A conversation of the cabinet with a new message from the agent leaves the cabinet and gets a sheet again. A conversation read again goes to the top of the list.
  - The list empties at the start of a new day (local time). It keeps at most 60 conversations. It is in the saved data, so it stays after a restart on the same day.
- With "reduce motion", a read sheet fades in place of its flight.

## New cards

- Each new card on the open board (`card.created`) is a paper plane. It comes in through the window of the lobby of this computer nearest to the reception, small at first, and glides on a soft curve into the mail tray (about 2 s). Then the card shows in the tray for 20 s and fades.
- One plane flies at a time. The next cards wait in line, at most 3.
- With "reduce motion", the card shows in the tray at once, with no flight.

## The chat panel

- Click a person, or the "?" bubble of a person, to talk to its agent. A warm card panel opens at the right. Its header shows a stripe in the agent color, the agent name, its state, its kind and its project (or "Lobby").
- When the panel covers the person, the view glides in about 500 ms, so that the person shows in the middle of the free part of the screen. The buttons at the top right go to the left of the panel. The off-screen markers stay in the free part. On a narrow page, the buttons and the minimap hide while the panel is open.
- The panel shows the newest conversation of the agent (Markdown, the last 40 messages, dots while the agent works). This is the newest conversation, not archived, whose newest send went to this agent (`toko.threads.of`, field `agent` of `threads`). If this conversation is unread, the panel marks it read (action `thread.read`), as the Threads view does. The panel reads the conversation again every 4 s.
- Type a message and press Enter (Shift+Enter for a new line): the message is a reply in this conversation (action `reply`). When the panel shows no conversation, the message goes to the agent (`toko.message`, action `message`): Toko continues the conversation of the agent, or makes a new card queued on the agent. An older Toko without `message` makes a new card queued on the agent (action `capture` with a target).
- The arrow button opens the conversation in the Threads view (action `open`). Esc, the close button or a click on the scene out of a person closes the panel.
- Send options. Under the message box: "Clear context" (Toko clears the context of the agent before the message), and "When idle" or "At" with a time. The time is today, or tomorrow when it is past. The options go with `reply`, `message` or `capture` (fields `clearFirst` and `at`). After a send, they go back to "Clear context" off and "When idle". The options do not show while the agent is blocked: the message box then answers the question.
- Queued. Above the message box, the section "Queued (N)" lists the sends that wait for the agent, in the order of the queue (action `queue`, read with the conversation every 4 s and just after a send). Click its title to fold it. It does not show when the queue is empty. Each row has the title of the card, then:
  - "Clear": on, Toko clears the context before this send (action `queue.edit` with `clearFirst`). Only for an agent that can clear.
  - The time, "When idle" or "At HH:MM": a click opens a small editor with When idle / At and a time field. "Save" changes the time (action `queue.edit` with `at`). Esc closes the editor.
  - "Send now" (action `queue.now`) and the cross, which cancels the send (action `queue.cancel`).
  - After a queued message, the status line says "Queued. Change it in Queued." Errors show in the status line.
- Quick answers. When the agent is `blocked`, the panel reads its question every 2 s (action `question`) and shows it above the message box: the tabs of the question (a check mark on the answered tabs), the question text, and one button per option (key, label, description). Click an option, or press its digit key when the focus is not in a text field: the panel sends the key (action `answer`) and reads the question again after 600 ms. The option that opens a text field ("Type something.") puts the focus in the message box. When the question has no options, the panel shows the last lines of the terminal. While the agent is blocked, the message box sends a custom answer (action `answer` with a text), and its placeholder is "Answer the agent".
- Feed a card. The card button in the panel header opens a list of the newest cards (actions `boards` and `cards`), with a search field that filters by title. The list shows at most 50 cards. Click a card: Toko queues it on the agent (action `send`, When idle), and the status line says "Card queued". Esc or a click outside closes the list.
- Panel width. Drag the handle on the left edge of the panel to change its width, from 320 px to 720 px (at most 70 % of the page). With the focus on the handle, the left and right arrow keys change the width by 16 px. Double click the handle to get the default width again.

## Actions on a person

- Right-click a person: a small menu (`toko.ui.menu`) with "Open chat", "Rename" and "Send home". Esc or a click outside closes it. A right-click elsewhere shows the menu of the page.
- "Open chat" opens the chat panel on its agent, as a click on the person does.
- "Rename" opens the form "Rename" (see "Rename an agent"). It shows only when Toko can rename the agents of its machine.
- "Send home" closes the chat panel of this agent. The person stands, waves once and walks to the door of its room while Toko closes the pane of the agent (action `agent.close`):
  - Done: the person goes out by the door, then goes. An agents list sent just before the end does not bring it back (15 s).
  - Error, or no answer in 10 s: the person walks back to its spot and sits, and the error shows for 4 s as a message (`toko.ui.toast`) above the person.
  - During the walk, you cannot click the person and its tooltip says "Going home...".
  - With "reduce motion", the person fades out, and fades in again after an error.
- Without `agent.close`, "Send home" is off, with the tooltip "This Toko cannot stop an agent."

## Hire an agent

A click on one of these places opens the form "Hire" (action `agent.start`):

- The door of a project room, or a free desk of this room (a desk with a closed laptop): an agent for this project. The title is "Hire for <project>".
- The glass door of a lobby, or a free desk of this lobby: an agent on this machine, in any folder. The title is "Hire on <machine>".

When you hover these places, the pointer is a hand and the tooltip shows the title. A person in front of the door keeps its click.

The form is a popover in the card look of the office, near the place that you clicked, with a stripe in the accent color of the room. It has these fields:

- Name: a free name, `<project>-<n>` in a project room or `agent-<n>` in a lobby, with the smallest n from 2 that no agent of the machine has. The name has 1 to 40 letters, digits, dots, dashes or underscores, and does not start with a dash. A name that is not correct shows a message under the field.
- Agent: a list of the agent kinds of the machine (pi, claude, codex, and others). The form selects the most frequent kind of the room, else `claude`, else the first kind.
- Folder: in a project room, the working folder of an agent of the room. You can change it. In a lobby, or when the folder of the room is not known, the field is empty and the recent folders of the machine show under it (the recent folders of Toko, then the folders of the agents of the machine, at most 5). Click a folder to put it in the field.

"Hire" (or Enter) starts the agent. In a project room, the new agent goes next to an agent of the room (field `near`). While Toko starts the agent, the button shows "Hiring...". An error shows in the form, and the form stays open. "Cancel", Esc or a click outside closes the form. When Toko cannot reach the machine, the form says "<machine> is not reachable." and "Hire" is off.

After the start, the form closes. The door that you clicked stays ajar, with a small label "Hiring <name>..." above it, until the new agent comes (at most 20 s). The new agent comes in the next agents list and comes in by the door of its room.

Without the actions `hosts` and `agent.start` (an older Toko), the doors and the free desks do nothing.

## Rename an agent

- "Rename" in the menu of a person, or `F2` while the chat panel is open, opens the form "Rename" above the person. The field shows the name, selected.
- Enter renames the agent (action `agent.rename`). Esc, "Cancel" or a click outside closes the form. The name rule is the rule of "Hire". An error shows in the form.
- The new name comes in the next agents list: the labels, the name tag and the header of the chat panel show it. The person keeps its look (skin, hair and shirt color): the look comes from the name at the first start of the person, not from the new name. After a restart of the mod, a renamed person gets the look of its new name.
- "Rename" shows only with the action `agent.rename` and when the machine of the agent can rename (field `canRename` of `hosts`, false on a Herdr 2 host). The office reads `hosts` at the start and when you open a form or a menu, at most once in 30 s.

## Move around

- Drag the scene to pan. Release with speed: a short glide.
- Mouse wheel: zoom at the pointer.
- At the start and with `0`, all the buildings fill the screen, with a small margin above the roof signs. When a building comes (the first agent of a new machine) and the view showed everything, the view fits all the buildings again.
- Arrows or `W` `A` `S` `D`: pan while the key is down. The letter keys go by their place on the keyboard: on an AZERTY keyboard they are `Z` `Q` `S` `D`. When your avatar of The Yard is out (in the garden or in a raid), these keys move your avatar, not the view (see "You tend the garden" and "You lead the defense"). A letter at the place of one of these keys does no other action (on a Dvorak keyboard, the "e" key moves your avatar to the right). `+` or `=`: zoom in. `-`: zoom out. `0` or the button at the top right: fit all the buildings.
- Double-click a room: fit this room. Double-click it again: fit all the buildings.
- The minimap at the bottom left shows the buildings, the rooms, one dot per agent (a pulsing red dot for a blocked agent) and the view. Click or drag on it to move the view. `M` shows or hides it.
- The "Names" check box at the top right shows or hides the agent names on the labels of the zoomed-out view. Without names, each label is a small mark in the agent color (with the red dot of a blocked agent). `N` does the same. The name tags under the desks (from zoom 0.9) do not change.
- The "Yard" check box at the top right, or `Y`, turns the game The Yard on or off (see "The Yard (a game)").
- During a raid of The Yard, `P` pauses or resumes the raid, and `Esc` pauses it when the chat panel is closed. `Space` throws a bubble bomb, `R` reloads, and `F` makes the soldiers follow you (not full screen).
- An agent that waits for you outside the view shows as a round amber "?" marker at the edge of the screen. Click it: the view goes to the agent. `B` goes to the next agent that waits for you. A marker does not cover the HUD of The Yard: on the top edge it goes to the right of the HUD, on the left edge under it.
- Full screen: the button next to the fit button, or the `F` key (not during a raid). `Esc` or `F` stops it.
- `?`: a card with all the keys of the office and of the game.
- `Esc` closes an open menu, the card list or the time editor of a queued send first, then the chat panel. `Esc` also works in the message box.
- `F2`: rename the agent of the open chat panel.
- The keys do nothing while you type in a text field.
- Under zoom 0.5, the small details do not show (frame contents, clock hands, book spines). Under zoom 0.9, the name tags under the desks do not show: the labels above the people show in their place. Only the rooms in the view are drawn.
- With the system setting "reduce motion", the plants and the trees do not sway, the people move less and do not walk, the papers and the planes do not fly, and the view does not glide after a drag.

## The Yard (a game)

The Yard is a small and calm game in front of the buildings. It gives you short things to do while your agents work, and it shows their work in a new way: each working agent makes the garden grow faster, and each task that an agent finishes drops a supply crate with seeds and coins. You do the garden work yourself with your avatar, "You": go out, open a crate to read the task, plant, water and harvest, open more beds, decorate the yard, and sometimes defend it against comic zombies with your resting agents. A First steps card teaches the game, and tips help you. A journal keeps your day, your garden and 18 achievements.

The game never opens the chat panel by itself and never takes a click from the office. While an agent waits for you, the game shows no new prompt.

The game is on at the first start. To turn it off, clear the "Yard" check box at the top right, or press `Y`. When the game is off, it draws nothing, runs no timer and takes no click, and the office works as before. Your progress stays. When you turn it on again, the garden comes back as it was, with the growth of the time away.

### The yard

- Each building has a garden on the lawn in front of it, left and right of its path: 12 bed places, in 2 columns and 3 rows on each side. At the start, the building of this computer has 4 open beds, the 4 nearest to the path. The other buildings have no open bed.
- A closed place is a dashed outline on the grass. Hover it to see its price ("Open this bed: 40 coins"). Click it: your avatar walks there and opens it.
- The garden shed stands at the left of the beds of this computer. Click it: your avatar walks there and opens the shop. The garden tap stands in front of its right corner: it fills your watering can.
- In front of the beds, a free band of grass holds the posts of the soldiers (see Raids), then the crates. Bought decorations go to 10 fixed spots of the yard of this computer.
- A low wood fence closes the bottom of the garden of each building, with an opening for the path, bushes at its ends and at the path, and a small tree at each side.
- In front of the closed places of a building with no open bed, a small wood sign shows the price of a bed ("Open a bed: 40 coins"). Click it to open a bed there.
- When the game is on, "fit all" (`0`) also shows the yard.

### Plants

| Plant | Time to ripe (rate 1) | Harvest | Level | Seed price |
| --- | --- | --- | --- | --- |
| Daisy | 8 min | 2 coins, 3 bloom | 1 | 5 |
| Carrot | 12 min | 6 coins | 1 | 8 |
| Tulip | 20 min | 4 coins, 6 bloom | 2 | 12 |
| Tomato | 30 min, then fruit again 3 times, every 15 min | 8 coins each time | 3 | 20 |
| Sunflower | 45 min | 6 coins, 12 bloom | 4 | 25 |
| Pumpkin | 90 min | 40 coins | 5 | 45 |
| Apple tree | 4 h, then apples every 60 min | 10 coins each time | 6 | 90 |
| Blossom tree | 8 h | 60 bloom, one time; then it stays in bloom | 8 | 150 |

- Plant: your avatar goes to an open empty bed (click the bed, or `E` next to it). It kneels, and a popover shows the seeds that you have. Click a seed to plant it.
- A plant has 5 stages: seed, sprout, young, mature and ripe. Hover a plant to see its stage and the time to ripe.
- Growth rate: `1 + 0.25 * W`, where W is the number of working agents, at most 6 (so 1 to 2.5). The greenhouse adds 10 %. The HUD shows the rate ("x1.75").
- Time away: at the start, or when you turn the game on, the time since the last save (at most 12 hours) grows the plants at rate 0.5. A message says how many plants grew.
- Water: at the sprout, young and mature stages, a plant needs water one time. A thirsty plant shows a blue drop and stops growing. It never dies. Your avatar waters it with one unit of its watering can (+1 xp).
- Harvest: a ripe plant has a soft glow ring. Your avatar bends down and puts the crop in its basket: you get its coins, and xp = coins + bloom. A flower or a vegetable goes away, and its seed comes back with a 30 % chance. A tomato and the trees stay and fruit again.
- Beauty: the bloom of the ripe flowers and trees in the yard. Each 10 beauty gives +1 % coins in the crates, at most +50 %.

### Supply crates

- When an agent finishes a task (event `agent.done`), a crate in the agent color falls on a parachute in front of the building of the agent (about 3 s). Its label shows the agent name. The crate keeps the newest conversation of the agent.
- At most 8 crates wait in the yard. A 9th crate opens at once into your inventory, with a message.
- Hover a crate to see the agent and the task. Your avatar opens it (click the crate, or `E` next to it): the loot goes to the HUD, and a popover shows the task, the agent, the time, the loot and "Read". "Read" opens the chat panel on this conversation. `Esc` or a click outside closes the popover.
- Loot: `8 + 2 * level` coins with the beauty bonus, and 2 seeds of your level and below (the cheap seeds more often). A 10 % chance gives a rare seed of the next level. A task of more than 20 minutes gives one more seed. The first crate of the day gives double coins. A crate gives 4 xp.

### HUD, shop and levels

- The HUD at the top left shows your level (a ring with the xp), your coins, your seeds, the growth rate, the water in your watering can (a small blue gauge), and the buttons "Go out" (a door), "Tips" (a light bulb) and "Call a raid" (a siren). Hover the rate to read its rule. It shows only when the game is on.
- The shop (your avatar opens the shed) has three tabs. "Seeds": the seeds of your level and below, with their price; the other seeds show their level. "Yard": "Open a bed" (40 coins, then 20 more for each bed that you buy; the next free place, this computer first), the "Big can" (3 levels: 80, 200 and 450 coins; each level holds 3 more units of water), and the decorations: bench (30), lamp post (40), bird bath (60), garden gnome (80), scarecrow (100), stone fountain (250), greenhouse (400, +10 % growth rate), Toko flag (120) and beehive (200, +1 coin on each flower harvest). You buy each decoration one time. "Armory": upgrades for the raids (see "Armory"). The left and right arrow keys move between the tabs.
- xp to the next level: `50 * level * level`. At a new level, a banner shows over the yard ("Level 4: Sunflower unlocked"), and you get one more open bed for free.
- xp comes from: a harvest (coins + bloom), a watering (1), a crate (4), a medal crate (10), a zombie down (1, a brute 4).
- With the system setting "reduce motion", the crates fade in with no parachute, the coins do not fly to the HUD, and the new things fade in.

### You tend the garden

Your avatar "You" (the office manager with the red cap, see "You lead the defense") does the garden work. Nothing in the garden happens at a distance: your avatar walks to the thing, then does the work.

- Go out: press `G`, or click the "Go out" button (a door) of the HUD. Your avatar comes out of the glass doors of the lobby of this computer, and the view glides to it (zoom 0.9 at least) and follows it softly. Press `G` again, click "Go in", or walk up into the glass doors: your avatar goes in. Not during a raid.
- Move: while your avatar is out, `W` `A` `S` `D` (`Z` `Q` `S` `D` on an AZERTY keyboard) or the arrows move it at 180 wu/s, a little slower on an open bed. Inside, these keys move the view as before. A move of the view by you (a drag, the wheel, `B`, a click on a person) stays until your avatar walks again.
- A small chip under the HUD says "Outside: WASD move, E use, G go in" (ZQSD on an AZERTY keyboard) while your avatar is out.
- Click the lawn: your avatar walks there, and a small ring marks the point. The chat panel stays open. Two clicks on the lawn do not fit the view.
- Click a bed, a plant, a crate, the shed or the tap: your avatar walks next to it, then does the work. When it is in, it comes out first. A click on a thing of the office (a person, a sheet, a door, a sign) keeps its office action.
- Next to a thing (60 wu), a prompt floats above your avatar, and `E` does the work: "E: water Tomato", "E: harvest Carrot", "E: plant a seed", "E: open crate from shop-api", "E: fill the can", "E: open the shed". With two things in reach, the nearest one. A closed place has no prompt (`E` never spends coins by chance): click it to open it. In a raid, `E` works only at the tap.
- The watering can holds 5 units of water (the Big can: 8, 11 or 14). A watering uses one unit: your avatar tilts the can and the water falls on the plant. With an empty can, the prompt says "The can is empty. Fill it at the tap." At the tap, "E: fill the can" fills it in 1 s, with a small splash. The gauge of the HUD and a band on the can show the water.
- Harvest: your avatar bends down, the crop goes up into the basket in its hand, then the coins fly to the HUD. Plant: your avatar kneels while the seed popover is open. A crate or the shed: the popover opens above the thing and your avatar.
- The first 3 times, a soft pulsing arrow shows above the nearest thirsty or ripe plant while your avatar is out.
- With the system setting "reduce motion", your avatar glides with no walk, the door fades, the arrow does not move, and the crop does not fly. The work still works.

### First steps

A small card under the HUD (at the bottom of a narrow page) teaches the game: "First steps", with 6 steps in any order, each with its key:

1. Go out (`G`).
2. Walk (`WASD` or `ZQSD`, or click the lawn).
3. Fill the can at the tap (`E`).
4. Water a thirsty plant (`E`).
5. Harvest a ripe plant (`E`).
6. Open a crate (`E`).

A done step gets a check mark and 5 coins. All the steps: 50 coins more, a message "First steps done: +50 coins, you are a gardener.", and after 5 s the card folds into the "Tips" button. The arrow at the top of the card folds it at any time; the "Tips" popover opens it again. The card keeps its state. A new garden, and a garden of an older version, show the card.

### Tips and keys

- The "Tips" button (a light bulb) of the HUD opens a popover with one short tip, its number ("3 of 15") and "Next tip". There are 15 tips, they go round.
- While your avatar is out, a new tip shows for 6 s as a small line under the HUD each 10 minutes, at most 3 times a day. Never during a raid, and never while an agent waits for you.
- `?` opens a card with all the keys of the office, of the yard and of a raid. The movement keys show as `WASD` or `ZQSD`.

### Raids

Sometimes zombies come to the yard. They are comic and harmless to the office: a slow walk, big eyes, green-gray skin and torn clothes in pastel colors, and no blood. You choose to defend the yard or not.

- The offer: after every 3rd crate that you open, or 25 to 40 minutes after the last raid, a pill with a red siren shows above the yard: "Zombies at the fence!", with "Defend" and "Not now". Two zombies wait at the sides of the yard. "Not now", or no answer in 30 s: the zombies go away, with no penalty, and the next offer comes in 25 to 40 minutes.
- No offer while an agent waits for you, while the page is hidden, or with "reduce motion". You do not need an idle or done agent: your avatar can defend the yard alone.
- The siren button of the HUD ("Call a raid") starts a raid now, with the same conditions. Hover it to see why it is off.
- Defend: your avatar comes out first (see "You lead the defense"). Then each idle and done agent (at most 6, this computer first) goes out as a soldier. The person stands up, walks out by the door of its room, comes out by the glass doors of the lobby with an olive helmet, a vest and a toy blaster, and takes a post in the band in front of the beds. The shirt in the agent color stays visible at the arms and the collar, and the label of the agent shows when you zoom out. Hover a soldier to see its agent; click it to open the chat panel, right-click it for its menu, as on the person.
- The soldiers hurry: about 4 s from the lobby and 6 to 7 s from a room to their post.
- The zombies: 3 waves in about 75 s, `4 + 2 * wave + level` zombies each (`2 + wave + level` when no soldier goes out), from the left and right sides of the buildings (at most 850 wu from the path of a wide building: there they fade in). A shambler is slow (35 wu/s), a runner is fast (80 wu/s); both fall after 1 hit. From level 3, a brute comes: big and slow (25 wu/s), 5 hits, with a small health bar. A zombie walks to the nearest bed with a plant, or to the glass doors of the building when the yard has no plant. The first zombie comes in range of a soldier about 6 to 7 s after "Defend".
- Shots: each soldier shoots by itself at the nearest zombie within 300 wu, every 1.6 s. You fire with your avatar, and you give orders to the soldiers (see "You lead the defense"). A hit zombie flashes white; at its last hit it falls over and puffs into dust and petals, and you get 3 coins (a brute: 12).
- Damage: a zombie that reaches a plant munches it for 4 s. The plant goes back one stage. A plant never dies. A zombie at the glass doors knocks on the glass, then goes away.
- Your agents first. A soldier whose agent works again (or waits for you) goes back to its desk at once. When an agent waits for you, the raid pauses: the zombies and the soldiers stop, a gray veil covers the yard, and a pill says "<agent> needs you. Raid paused.". "Resume" is on when no agent waits for you. `P` pauses or resumes the raid; `Esc` pauses it when the chat panel is closed. When no soldier is left, the raid goes on: your avatar defends the yard alone.
- The end: after the last wave, a banner shows "Yard defended" with your grade, the zombies down by you and by the soldiers, your accuracy, the plants saved, the coins and the score (see "Score"). A gold medal crate with a star falls in front of this computer: `20 + 5 * level` coins, 3 seeds and a 30 % chance of a rare seed. The soldiers walk back in, and your avatar too (when it was out before the raid, it stays out); the view stays where it is.
- During a raid, the office works as usual. The zombies never go into a building, and a raid never changes the state of an agent.

### You lead the defense

In a raid you play with an avatar, "You": the office manager, with a white shirt and a rolled-up sleeve, a dark tie, a headset with a small microphone and a red cap. A dark label "You" shows above it at every zoom, and a soft ring shows on the grass under it. It never dies, and nothing about it is saved.

- Start: at "Defend" or "Call a raid", the avatar comes out of the glass doors of the lobby of this computer, before the soldiers (when it is out already, it stays where it is). The view glides to it (zoom 0.9 at least) and then follows it with a soft lag. The mouse wheel still zooms.
- Move: `W` `A` `S` `D` (`Z` `Q` `S` `D` on an AZERTY keyboard) or the arrows, at 180 wu/s, a little slower on an open bed. The avatar stays on the lawn of the yard: it never goes into a building. It faces the cursor. In a raid it holds its blaster, out of a raid its watering can.
- Fire: over the yard, the cursor is a crosshair. Hold the left button to fire at the cursor: 4 shots per second, a magazine of 8 shots, then a reload of 1.2 s. `R` reloads before the magazine is empty. An arc around the crosshair shows the shots left, or the reload. A shot is a fast blue tracer from the blaster: it hits the first zombie on its line, at most 420 wu away (1 hit). A drag on the lawn fires and does not move the view. A click on a thing of the office (a person, a sheet, a door, a sign) keeps its action and does not fire.
- Bubble bomb: `Space` or the middle button throws a big soap bubble at the cursor (at most 360 wu away). After 0.6 s it pops in a splash of foam: each zombie within 90 wu falls; a brute loses 1 hit and stands still for 2 s. The bomb is ready again after 8 s: the bubble button of the HUD shows the time in a ring. A click on this button throws a bomb at the last point of the cursor.
- Knocked down: a zombie that touches the avatar knocks it down. It sits on the grass with small turning stars for 2.5 s (4 s after a brute), and cannot move or fire. Then it blinks for 1.5 s, and no zombie can knock it down. A walking zombie that comes within 140 wu of the avatar goes for it.
- Orders to the soldiers. Right-click the lawn: the soldiers walk to this point and hold it, and a small red flag shows the rally point. Right-click a zombie: all the soldiers in range shoot it at once and keep their fire on it (a red target mark turns around it). `F`: the soldiers follow you in a loose group behind you; `F` again: they hold where they stand. Without an order, a soldier shoots the nearest zombie. Right-click a person (also a soldier): its menu. Out of a raid, the right click does not change.
- Pause: `P`, `Esc` or an agent that waits for you pause the raid. The avatar stops too, and the keys move the view.
- Help: at the first raid, a card at the top right shows the keys for 8 s, or until your first shot: "WASD: move. Hold click: fire. Space: bubble bomb. Right click: give orders. F: follow me." (ZQSD on an AZERTY keyboard). The "?" button of the raid pill shows the same keys at any time, with `R` and `P`. The mod finds the keyboard layout at the first key at the place of W, A, Q or Z (before it: AZERTY for a French browser) and saves it (key `layout`).

### Score

- Each zombie down by your avatar adds to a combo: the next one down within 2 s makes it x2, then x3, up to x5. The coins of the zombie are multiplied by the combo. An orange "x3" shows in the HUD.
- The score of a raid: 10 points for a shambler or a runner down by you, 40 for a brute (times the combo); half for a zombie down by a soldier; 25 points for each plant saved; and your accuracy times 100 (from 5 shots).
- The grade: half for the zombies down (all of them: 0.5), 30 % for the plants saved, 20 % for your accuracy. S from 0.95, A from 0.8, B from 0.6, else C. All the zombies down and all the plants saved with 60 % accuracy gives an A; S needs about 75 % accuracy.
- The best score and the best grade are saved. The journal shows the best grade of today, and your best raid.

### Armory

The third tab of the shed. Each upgrade has 5 levels; the prices go up: 150, 400, 900, 1800 and 3500 coins (6750 coins for the 5 levels of one upgrade).

| Upgrade | Each level |
| --- | --- |
| Blaster | +1 shot per second (4 to 9) |
| Magazine | +3 shots (8 to 23) |
| Bubble bomb | -1 s to get ready (8 to 3 s), +10 wu of splash (90 to 140) |
| Boots | +12 wu/s (180 to 240) |
| Soldier training | The soldiers fire 10 % faster |

A full row shows "Max". The Armory spends the coins that pile up after the first week.

### Gardeners

When no raid is on, an agent that is idle for more than 2 minutes waters a plant that is thirsty for more than 5 minutes (you have the first chance): it goes out with a straw hat (with a ribbon in the agent color) and a watering can, walks to the plant, waters it (+1 xp) and walks back in. At most 2 gardeners go out at a time, each to its own plant. When the state of its agent changes, a gardener goes back at once. With "reduce motion", no gardener goes out.

### Journal

Click the counters of the HUD to open the journal, under the HUD. Click them again, press `Esc` or click outside to close it. It has three tabs (the left and right arrow keys move between them):

- **Today**: the time that your agents worked today ("Your agents worked 2 h 40 min today": the sum of the time in the state `working` that the mod saw today, for all the agents, while the game is on), the tasks done (the crates that you opened), the harvests, the zombies down, the coins that you earned, the best raid grade of today, and your streak.
- **Garden**: your level and an xp bar, the beauty and its bonus, your best raid (grade and score), your plants by stage, and your decorations.
- **Achievements**: 18 badges. A badge that you have is in color; a locked badge is gray. Each badge shows its rule.

The counters of today start again at 0 each day.

### Achievements

| Badge | Rule |
| --- | --- |
| First crate, 10 crates, 100 crates, 500 crates | Open 1, 10, 100, 500 crates. |
| First harvest, 50 harvests | Harvest 1 time, 50 times. |
| First pumpkin | Harvest a pumpkin. |
| Apple time | Grow an apple tree until it is ripe. |
| Decorator, Full yard | Own 5 decorations, all the decorations. |
| Defender | Win a raid. |
| 100 zombies | Get 100 zombies down. |
| Not a leaf lost | Win a raid with no plant damaged. |
| Busy day | Open 20 crates in one day. |
| Harvest festival | Have 12 plants ripe at the same time. |
| Level 10 | Reach level 10. |
| Sharpshooter | Win a raid with 80 % accuracy or more, with 20 shots at least. |
| Untouchable | Win a raid with no knock down and 10 zombies down by you. |

You get each achievement one time. A new achievement shows a message with its badge. At the first start after an update, the achievements that you already have come with no message.

### Streak

Each day with at least one opened crate (not a medal crate) keeps your streak. From a streak of 2 days, a small flame with the count of days shows in the HUD. A day with no crate breaks the streak; the next crate starts it again at 1.

### The small life of the garden

- In the day (light mode), butterflies fly over the flowers. In the evening (dark mode), fireflies glow over the flowers.
- Petals fall from a blossom tree in full bloom.
- A plant that reaches a new stage bounces a little. A ripe fruit (carrot, tomato, pumpkin, apple) shines from time to time.
- With the system setting "reduce motion", none of this shows.

### Saved data

The key `yard` of the saved data keeps the game: `{ v, on, t, c, xp, lv, s, beds, d, cr, st, day, ach, sk, rb, rg, ar, tut, q, wc, tp, hint, bc }` (the version, on or off, the time of the save, the coins, xp and level, the seeds, the open beds, the decorations, the crates, the statistics, today, the achievements, the streak, the best raid score and grade, the 5 levels of the Armory, 1 when the help of the first raid showed, the First steps (bits 1 to 32: the done steps, 64: the card is folded), the water in the can, the tips `[index of the next tip, tip lines shown today]`, the hint arrows left, and the level of the Big can). The game saves at most every 5 s while things change, and it keeps the other keys of the saved data. The `yard` object stays under 24 KB (a full yard with all the achievements, the full Armory and the G5 fields is about 6.7 KB). The statistics count the zombies down (`st.zombies`, today in `day.zombies`), the raids won (`st.raids`), the pumpkins harvested (`st.pk`), the raids won with no plant damaged (`st.cl`), with 80 % accuracy (`st.ss`) and with no knock down (`st.ut`). `day` also keeps the coins earned today (`coins`), the seconds of work of the agents today (`wk`) and the best raid grade of today (`rg`). `sk` is `{ n, d }`: the count of days of the streak and the last day with an opened crate. A medal crate in `cr` has `m: 1`. A save of an older version loads: the new fields start at 0 (the can starts full, with 3 hint arrows, and the First steps card shows).

### Check outside Toko

In mock mode only, `window.yardDebug` drives the game from the console of the browser: `yardDebug.done("local|w1:p1")` drops a crate as `agent.done` does, `yardDebug.skip(30)` moves the game clock 30 minutes, `yardDebug.coins(100)` gives 100 coins, `yardDebug.tip()` brings the next tip line now (when your avatar is out), and `yardDebug.raid()` brings the raid offer now (it gives the reason when a raid cannot start, for example "shop-tests needs you."). In a raid, `import("/office/raid.js").then((r) => r.raidState())` gives the raid, the zombies and the avatar (`you`); `import("/office/garden.js").then((g) => g.gardenState())` gives the nearest thing and its prompt.

## Data

- The agents come from `toko.agents.watch`. A change of state sends the person to its new spot (see "Life in the office").
- An agent that is not in the list (for example the test agent of the Dev panel) shows in the lobby of this computer for 5 s (event `agent.state`).
- No agent: only the building of this computer, with only its lobby, and the note "No agents yet. Start an agent in Herdr."
- The conversations come from `toko.threads.watch` (fields `unread` and `agent`).
- The saved data of the mod (`toko.store`, one JSON object `{ camera: { x, y, zoom }, panelWidth, minimap, names, cabinet: { day, items }, yard, layout }`): the view (saved when it stops moving), the panel width, the minimap choice, the names choice, the list "Read today" of the filing cabinets, the game (see "The Yard (a game)") and the keyboard layout (`"azerty"` or `"qwerty"`, for the names of the movement keys in the help of a raid, the mode chip, the First steps and the keys card). At the start, a saved view replaces the fit of all the buildings. Without the actions `data` and `data.save`, nothing is saved.

## Permissions

- `read`: the actions `agents` (with the fields `colorHex`, `project`, `cwd` and `queued`), `threads` (with the fields `unread` and `agent`), `thread`, `thread.read`, `boards`, `cards`, `question`, `queue`, `open` and `hosts`, and the events `agents`, `threads`, `agent.state`, `agent.done` and `card.created`.
- `write`: the actions `reply`, `message` and `capture` with `clearFirst` and `at`, `send`, `answer`, `queue.edit`, `queue.now`, `queue.cancel`, `agent.close`, `agent.start` and `agent.rename`. The actions `data` and `data.save` need no permission. Full screen needs Toko with `allow="fullscreen"` on the mod frame.
- With an older Toko without the action `question`, the panel shows no question. Without the action `queue`, the panel has no send options and no "Queued" section. Without the field `unread`, the office shows no sheets. Without the field `agent` of `threads`, all the sheets lie in the mail tray.

The mod uses the SDK of Toko: `/_sdk/toko.js` (`toko.can`, `toko.store`, `toko.agents.watch`, `toko.threads.watch`, `toko.threads.of`, `toko.message`) and `/_sdk/ui.js` with `/_sdk/ui.css` (`toko.canvas`, `toko.ui.menu`, `toko.ui.popover`, `toko.ui.tooltip`, `toko.ui.toast`, `toko.ui.icon`, `toko.ui.key`). Rules in `style.css` give the SDK tooltip, popovers, menus and messages the warm card look of the mod. The chat panel (`chat.js`) is part of the mod, not the chat panel of Toko: it keeps the card look of the office and shows in full screen. It keeps its own Markdown renderer: `toko.markdown` makes `h1` to `h6` and links, and the style of the panel has rules for `h4` only.

## Check outside Toko

Serve the mods folder (`python3 -m http.server 8000` in `~/.local/share/mg.toko/mods`) and open `http://localhost:8000/office/`. The SDK starts in mock mode with the agents of `mock.json`. The theme follows the light or dark setting of the browser.
