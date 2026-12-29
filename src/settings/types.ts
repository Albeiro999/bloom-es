import type { ComponentType, ReactNode, SVGProps } from "react";
import { t } from "../i18n";

export interface WidgetConfig {
	left: string[];
	right: string[];
}

export type SettingsTab =
	| "whatsnew"
	| "general"
	| "appearance"
	| "notch"
	| "dock"
	| "overlays"
	| "tools"
	| "about";

/** Shortcuts the Buscador can use (`bloom-search-hotkey`). */
export const SEARCH_HOTKEYS = [
	"alt+space",
	"ctrl+space",
	"ctrl+alt+space",
	"win+alt+space",
	"ctrl+shift+space"
] as const;

const HOTKEY_LABEL_KEYS: Record<string, string> = {
	"alt+space": "settings.plus.search.keys.altSpace",
	"ctrl+space": "settings.plus.search.keys.ctrlSpace",
	"ctrl+alt+space": "settings.plus.search.keys.ctrlAltSpace",
	"win+alt+space": "settings.plus.search.keys.winAltSpace",
	"ctrl+shift+space": "settings.plus.search.keys.ctrlShiftSpace"
};

/** Its name, as "Alt + Espacio". */
export const hotkeyLabel = (hotkey: string) =>
	HOTKEY_LABEL_KEYS[hotkey]
		? t(HOTKEY_LABEL_KEYS[hotkey])
		: hotkey
				.split("+")
				.map((key) =>
					/^(?:shift|space)$/.test(key)
						? t(`settings.plus.search.keys.${key}`)
						: key.charAt(0).toUpperCase() + key.slice(1)
				)
				.join(" + ");

/** Web engines for «Buscar en la web» (`bloom-search-engine`). */
export const SEARCH_ENGINES = ["google", "bing", "duckduckgo", "brave"] as const;

/** Buttons the Centro de control can show (`bloom-control-buttons`, up to 8). */
export const CONTROL_BUTTON_IDS = [
	"focus",
	"battery",
	"tray",
	"bell",
	"settings",
	"restart",
	"mic",
	"awake",
	"dark",
	"capture",
	"lock",
	"night",
	"power"
] as const;

export const MAX_CONTROL_BUTTONS = 8;
export const DEFAULT_CONTROL_BUTTONS = "focus,battery,tray,bell,settings,restart";
/** The ones a new installation starts with. Who already uses Bloom keeps theirs. */
export const FRESH_CONTROL_BUTTONS = "focus,battery,tray,bell,settings,power";

/** Known button ids, no repeats, at most the maximum, in the saved order. */
export function cleanControlButtons(val: string | null): string {
	const ids = (val ?? "").split(",").map((id) => id.trim());
	const kept = ids.filter(
		(id, index) =>
			(CONTROL_BUTTON_IDS as readonly string[]).includes(id) && ids.indexOf(id) === index
	);
	return kept.slice(0, MAX_CONTROL_BUTTONS).join(",");
}

export interface SettingRowProps {
	/** Unique in its tab: where the settings search and Novedades land. */
	previewId?: string;
	/** Rows inside another row's options have none. */
	icon?: ComponentType<SVGProps<SVGSVGElement> & { size?: number; strokeWidth?: number }>;
	label: string;
	/** What it is about, when another row in sight has the same label. Heard, not seen. */
	of?: string;
	desc?: string;
	/** The whole row is a button. */
	action?: boolean;
	danger?: boolean;
	onClick?: () => void;
	/** The row's control. */
	children?: ReactNode;
	/** What can be adjusted about it, behind a chevron. */
	more?: ReactNode;
	/** Whether it is on: its options show only then. */
	on?: boolean;
}

/** To compare names whatever their accents and capitals. */
export const normalizeText = (text: string) =>
	text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase();
