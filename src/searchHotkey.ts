import { invoke } from "@tauri-apps/api/core";

/** Tried in this order. Ctrl + Space stays out: editors complete words with it. */
const SPARE = ["ctrl+alt+space", "win+alt+space", "ctrl+shift+space"];

/** What the backend takes: any keys held down and one more. Shift alone is for writing. */
const HOTKEY =
	/^(?=.*(?:ctrl|alt|win)\+)(?:(?:ctrl|alt|shift|win)\+)+(?:[a-z0-9]|f(?:[1-9]|1[0-2])|space|tab)$/;
export const isHotkey = (value: string) => HOTKEY.test(value);

type Pressed = Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey" | "keyCode">;

/** "ctrl+alt+k" for the keys that are down; null while they are not a shortcut yet. */
export function hotkeyOf(e: Pressed): string | null {
	// `keyCode` is the key Windows sees, also with AltGr or in a Russian keyboard.
	const { keyCode: code } = e;
	const key =
		code === 32
			? "space"
			: code === 9
				? "tab"
				: code >= 112 && code <= 123
					? `f${code - 111}`
					: (code >= 48 && code <= 57) || (code >= 65 && code <= 90)
						? String.fromCharCode(code).toLowerCase()
						: "";
	const held = [e.ctrlKey && "ctrl", e.altKey && "alt", e.shiftKey && "shift", e.metaKey && "win"];
	const hotkey = [...held.filter(Boolean), key].join("+");
	return isHotkey(hotkey) ? hotkey : null;
}

/** What else the shortcut does in Windows: AltGr + E writes "€", Ctrl + Space turns
 * the Chinese keyboard on. */
export function hotkeyClash(hotkey: string): "altGr" | "ime" | null {
	if (/^ctrl\+alt\+(?:shift\+)?[a-z0-9]$/.test(hotkey)) return "altGr";
	return /^(?:ctrl|win|ctrl\+shift)\+space$/.test(hotkey) ? "ime" : null;
}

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
