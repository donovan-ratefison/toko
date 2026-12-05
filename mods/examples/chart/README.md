# Chart

A card mod. Toko shows it in place of the text of each card with the tag `chart`.

- It reads the card with the action `card` and draws one bar for each line `label: number`, for example `Monday: 4`. A list mark (`- ` or `* `) before the label is fine.
- A negative number gives a red bar.
- It draws again when you edit the card (`card.updated`) and when the theme changes.
- Needs: `read` (the action `card` and the events).
