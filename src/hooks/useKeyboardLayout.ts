import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { listen } from "../tauriEvent";

export interface KeyboardLayoutInfo {
	tag: string;
	short_label: string;
	display_name: string;
	/** How many Windows has. */
	count: number;
	ime_mode: string | null;
	caps_lock: boolean;
}

/** The keyboard language in use, and what goes to the next one. */
export function useKeyboardLayout(enabled: boolean): [KeyboardLayoutInfo | null, () => void] {
	const [layout, setLayout] = useState<KeyboardLayoutInfo | null>(null);
	useEffect(() => {
		if (!enabled) return setLayout(null);
		let active = true;
		const unlisten = listen<KeyboardLayoutInfo>("keyboard-layout-changed", ({ payload }) =>
			setLayout(payload)
		);
		unlisten
			.then(() => invoke<KeyboardLayoutInfo | null>("get_keyboard_layout"))
			.then((info) => active && setLayout(info))
			.catch(() => {});
		return () => {
			active = false;
			unlisten.then((fn) => fn());
		};
	}, [enabled]);
	const next = useCallback(() => {
		invoke<KeyboardLayoutInfo>("cycle_keyboard_layout").then(setLayout).catch(console.error);
	}, []);
	return [layout, next];
}
