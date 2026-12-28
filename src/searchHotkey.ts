import { invoke } from "@tauri-apps/api/core";

/** Tried in this order. Ctrl + Space stays out: editors complete words with it. */
const SPARE = ["ctrl+alt+space", "win+alt+space", "ctrl+shift+space"];

const saveHotkey = (value: string) => invoke("save_setting", { key: "bloom-search-hotkey", value });

/**
 * Registers `chosen`, the saved shortcut of the search. When another program
 * has it, the first spare one that is free takes its place. Resolves to the
 * shortcut that works; rejects like `apply_search_hotkey` when none does.
 */
export async function claimSearchHotkey(chosen: string): Promise<string> {
	try {
		await invoke("apply_search_hotkey");
		return chosen;
	} catch (error) {
		if (!String(error).includes("in-use")) throw error;
		for (const spare of SPARE.filter((hotkey) => hotkey !== chosen)) {
			await saveHotkey(spare);
			const works = await invoke("apply_search_hotkey").then(
				() => true,
				() => false
			);
			if (works) return spare;
		}
		await saveHotkey(chosen);
		throw error;
	}
}
