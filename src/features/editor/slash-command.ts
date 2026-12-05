import type { Plugin } from "@tiptap/pm/state";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion } from "@tiptap/suggestion";
import { SlashMenu } from "./SlashMenu";
import { filterSlashItems, type SlashEditor, type SlashItem } from "./slash-items";
import { suggestionMenu } from "./suggestion-menu";

// One key instance, shared by Suggestion and exitSuggestion (Escape) and
// by the unregister call of CardEditor.
export const slashPluginKey = new PluginKey("slashCommand");

/**
 * Slash menu plugin ("/" at the start of a line, design 9.1). Built with the
 * Suggestion utility of @tiptap/suggestion. The CardEditor registers it with
 * editor.registerPlugin: Extension.create needs @tiptap/core, which is not a
 * direct dependency of this project.
 */
export function createSlashCommandPlugin(editor: SlashEditor): Plugin {
  return Suggestion<SlashItem>({
    pluginKey: slashPluginKey,
    editor,
    char: "/",
    startOfLine: true,
    items: ({ query }) => filterSlashItems(query),
    command: ({ editor: target, range, props }) => props.command({ editor: target, range }),
    render: suggestionMenu({ menu: SlashMenu, pluginKey: slashPluginKey }),
  });
}
