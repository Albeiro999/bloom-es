type Values = Record<string, string>;

/** The looks a new user can start from. None of them turns a tool on: that is `TOOL_LEVELS`. */
export type Recipe = "mac" | "win11" | "focus" | "dev" | "aesthetic" | "gamer";

export const RECIPES: Record<Recipe, Values> = {
	mac: {
		"bloom-dock-icon-style": "system",
		"bloom-dock-lens": "true",
		"bloom-dock-active-style": "dot",
		"bloom-dock-mode": "fixed",
		"bloom-corners-enabled": "true"
	},
	win11: {
		"bloom-dock-icon-style": "system",
		"bloom-start-icon": "windows",
		"bloom-dock-task-view": "true",
		"bloom-dock-active-style": "line",
		"bloom-dock-mode": "fixed",
		"bloom-theme-mode": "system"
	},
	focus: {
		"bloom-dock-icon-style": "mono",
		"bloom-dock-mode": "peek",
		"bloom-notch-mode": "smart",
		"bloom-dock-active-style": "none",
		"bloom-dock-badges": "false",
		"bloom-media-ambience-enabled": "false",
		"bloom-notice-music": "false"
	},
	dev: {
		"bloom-dock-active-style": "pill",
		"bloom-notch-system-enabled": "true",
		"bloom-status-widgets": '{"left":["cpu","ram"],"right":["net","battery"]}',
		"bloom-theme-mode": "dark"
	},
	aesthetic: {
		"bloom-dock-icon-style": "bloom",
		"bloom-dock-icon-tone": "color",
		"bloom-dock-active-style": "glow",
		"bloom-edge-shine-enabled": "true",
		"bloom-theme-animated": "aurora",
		"bloom-theme-color": "#a78bfa",
		"bloom-theme-saturation": "0.42",
		"bloom-theme-brightness": "0.15",
		"bloom-theme-mode": "custom"
	},
	gamer: {
		"bloom-dock-mode": "peek",
		"bloom-notch-mode": "peek",
		"bloom-dock-active-style": "glow",
		"bloom-notch-glow": "red",
		"bloom-notch-glow-reactive": "true",
		"bloom-notch-system-enabled": "true",
		"bloom-status-widgets": '{"left":["cpu","ram"],"right":["battery"]}',
		"bloom-theme-color": "#ff3b5c",
		"bloom-theme-saturation": "0.5",
		"bloom-theme-brightness": "0.1",
		"bloom-theme-mode": "custom"
	}
};

/** How many tools the Island and the Dock carry, whatever the look. */
export type ToolLevel = "essential" | "complete";

const TOOLS = [
	"bloom-search-enabled",
	"bloom-notch-notes-enabled",
	"bloom-notch-clipboard-enabled",
	"bloom-reminders-enabled",
	"bloom-notch-weather-enabled"
];
const allTools = (value: string): Values => Object.fromEntries(TOOLS.map((key) => [key, value]));

export const TOOL_LEVELS: Record<ToolLevel, Values> = {
	// As it comes from the factory.
	essential: allTools("false"),
	complete: allTools("true")
};

/** What the first steps read and change, with its value when it was never set. */
export const ONBOARDING_DEFAULTS: Values = {
	...TOOL_LEVELS.essential,
	"bloom-dock-icon-style": "system",
	"bloom-dock-icon-tone": "color",
	"bloom-dock-active-style": "line",
	"bloom-dock-badges": "false",
	"bloom-dock-lens": "false",
	"bloom-dock-task-view": "false",
	"bloom-start-icon": "default",
	"bloom-corners-enabled": "false",
	"bloom-edge-shine-enabled": "true",
	"bloom-media-ambience-enabled": "true",
	"bloom-notice-music": "true",
	"bloom-notch-glow": "album",
	"bloom-notch-glow-reactive": "false",
	"bloom-notch-system-enabled": "false",
	"bloom-theme-animated": "off",
	"bloom-theme-color": "#007aff",
	"bloom-theme-saturation": "0.5",
	"bloom-theme-brightness": "0.15",
	"bloom-theme-mode": "dark",
	"bloom-notch-mode": "fixed",
	"bloom-dock-mode": "smart",
	"bloom-search-hotkey": "alt+space",
	"bloom-status-widgets": '{"left":["weather"],"right":["battery"]}'
};

/** The settings in use, for the keys of `ONBOARDING_DEFAULTS`. */
export function onboardingValues(settings: Record<string, unknown>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(ONBOARDING_DEFAULTS).map(([key, fallback]) => [
			key,
			// "auto-hide" is what older versions called "smart".
			String(settings[key] ?? fallback).replace("auto-hide", "smart")
		])
	);
}

/** Which of `sets` those settings are, or null when they are the user's own mix. */
export function setOf<K extends string>(sets: Record<K, Values>, values: Values): K | null {
	return (
		(Object.keys(sets) as K[]).find((id) =>
			Object.entries<string>(sets[id]).every(([key, value]) => values[key] === value)
		) ?? null
	);
}

/**
 * What choosing `wanted` changes. `undo` is what the choice before had replaced:
 * it goes back first, so nothing of that one is left behind. With nothing in
 * `wanted`, everything goes back. Returns the settings to save and the `undo`
 * of this choice.
 */
export function setChanges(
	wanted: Values,
	values: Values,
	undo: Values
): { changes: Values; undo: Values } {
	const before = { ...values, ...undo };
	const { "bloom-theme-mode": mode, ...rest } = { ...undo, ...wanted };
	// Last: the theme is painted when the mode arrives.
	const after = mode === undefined ? rest : { ...rest, "bloom-theme-mode": mode };
	return {
		changes: Object.fromEntries(
			Object.entries(after).filter(([key, value]) => values[key] !== value)
		),
		undo: Object.fromEntries(Object.keys(wanted).map((key) => [key, before[key]]))
	};
}
