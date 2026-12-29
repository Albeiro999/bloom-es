import { DEFAULT_ENABLED_FOLDERS } from "../dockExtras";
import { freshDefaults, systemRegion } from "../regional";
import { DEFAULT_CONTROL_BUTTONS } from "./types";

/** What each setting is worth when it was never saved. */
const DEFAULTS: Record<string, string> = {
	"bloom-language": "system",
	"bloom-low-battery-threshold": "20",
	"bloom-show-update-indicator": "true",
	"bloom-hide-from-capture": "false",
	"bloom-battery-saver-auto": "true",

	"bloom-theme-mode": "dark",
	"bloom-theme-color": "#007aff",
	"bloom-theme-saturation": "0.5",
	"bloom-theme-brightness": "0.15",
	"bloom-theme-opacity": "0.8",
	"bloom-theme-blur": "20",
	"bloom-theme-animated": "off",
	"bloom-edge-shine-enabled": "true",
	"bloom-corners-enabled": "false",
	"bloom-scale": "1",

	"bloom-notch-mode": "fixed",
	"bloom-notch-edge-delay": "200",
	"bloom-notch-monitors": "primary",
	"bloom-notch-monitor-ids": "[]",
	"bloom-notch-monitor-modes": "{}",
	"bloom-notch-media-all-displays": "true",
	"bloom-notch-remember-panel": "true",
	"bloom-notch-default-panel": "calendar",
	"bloom-notch-wheel-mode": "panels",
	"bloom-status-widgets": '{"left":["weather"],"right":["battery"]}',
	"bloom-notch-status-always": "false",
	"bloom-privacy-indicator": "false",
	"bloom-notch-offline-badge": "true",
	"bloom-notice-charger": "true",
	"bloom-notice-low-battery": "true",
	"bloom-notice-devices": "true",
	"bloom-notice-music": "true",
	"bloom-notice-caps-lock": "true",
	"bloom-calendar-enabled": "true",
	"bloom-notch-timer-enabled": "false",
	"bloom-timer-sound-enabled": "true",
	"bloom-day-greeting": "false",
	"bloom-notch-command-center-enabled": "true",
	"bloom-control-buttons": DEFAULT_CONTROL_BUTTONS,
	"bloom-notch-system-enabled": "false",
	"bloom-notch-devices-enabled": "false",
	"bloom-music-mode-enabled": "true",
	"bloom-media-layout": "classic",
	"bloom-music-compact-notch": "true",
	"bloom-media-visualizer-enabled": "true",
	"bloom-lyrics-enabled": "false",
	"bloom-media-ambience-enabled": "true",
	"bloom-notch-glow": "album",
	"bloom-notch-glow-reactive": "false",
	"bloom-notch-glow-always": "false",
	"bloom-media-compact-glow-enabled": "true",
	"bloom-notch-weather-enabled": "false",
	"bloom-weather-wind-unit": "auto",

	"bloom-dock-enabled": "true",
	"bloom-dock-mode": "smart",
	"bloom-dock-edge-delay": "200",
	"bloom-dock-monitors": "primary",
	"bloom-dock-monitor-ids": "[]",
	"bloom-dock-monitor-modes": "{}",
	"bloom-dock-per-monitor-apps": "true",
	"bloom-dock-adaptive": "false",
	"bloom-dock-icon-style": "system",
	"bloom-dock-icon-tone": "color",
	"bloom-dock-active-style": "line",
	"bloom-start-icon": "default",
	"bloom-dock-lens": "false",
	"bloom-dock-icon-only": "false",
	"bloom-dock-badges": "false",
	"bloom-dock-separator-enabled": "true",
	"bloom-dock-preview-enabled": "true",
	"bloom-dock-live-preview": "true",
	"bloom-dock-live-peek": "false",
	"bloom-dock-flash-alerts": "true",
	"bloom-dock-jumplist-enabled": "true",
	"bloom-dock-middle-click": "new",
	"bloom-dock-wheel-volume": "false",
	"bloom-dock-show-background-apps": "true",
	"bloom-dock-show-hidden-icons": "false",
	"bloom-dock-win-number-enabled": "true",
	"bloom-dock-task-view": "false",
	"bloom-dock-extras-position": "off",
	"bloom-dock-extras-drives": "true",
	"bloom-dock-extras-hidden-drives": "",
	"bloom-dock-extras-recycle-bin": "true",
	"bloom-dock-extras-folders": DEFAULT_ENABLED_FOLDERS,
	"bloom-dock-folder-stack": "false",

	"bloom-volume-overlay-enabled": "true",
	"bloom-volume-overlay-position": "left",
	"bloom-volume-edge-enabled": "true",
	"bloom-brightness-overlay-enabled": "true",
	"bloom-brightness-overlay-position": "right",
	"bloom-brightness-edge-enabled": "true",
	"bloom-overlay-edge-delay": "300",

	"bloom-search-enabled": "false",
	"bloom-search-hotkey": "alt+space",
	"bloom-search-files": "true",
	"bloom-search-engine": "google",
	"bloom-search-url": "",
	"bloom-reminders-enabled": "false",
	"bloom-notch-notes-enabled": "false",
	"bloom-notch-clipboard-enabled": "false",
	"bloom-clipboard-persist": "false",
	"bloom-captures-enabled": "false",
	"bloom-notch-transfers-enabled": "false",
	"bloom-shelf-persist": "false",
	"bloom-agent-alerts-enabled": "true"
};

/** Clock, week and degrees start as the PC writes them. */
export function defaultOf(key: string): string | null {
	if (key in DEFAULTS) return DEFAULTS[key];
	const region = systemRegion() ?? {
		locale_tag: "",
		use_24h: false,
		first_day_of_week: 0,
		temp_unit: "c" as const,
		wind_unit: "kmh" as const
	};
	return freshDefaults(region, {})[key] ?? null;
}

/**
 * The settings each row changes, by `tab:previewId`. What the user made (groups,
 * folders, the city, the profiles) is not here: it has no value to go back to.
 */
// oxfmt-ignore
export const ROW_SETTINGS: Record<string, readonly string[]> = {
	"general:language": ["bloom-language"],
	"general:24-hour-time": ["bloom-time-format-24h"],
	"general:low-battery-alert": ["bloom-low-battery-threshold"],
	"general:update-indicator": ["bloom-show-update-indicator"],
	"general:hide-from-capture": ["bloom-hide-from-capture"],
	"general:battery-saver-auto": ["bloom-battery-saver-auto"],

	"appearance:theme-mode": ["bloom-theme-mode"],
	"appearance:custom-theme-color": ["bloom-theme-color", "bloom-theme-saturation", "bloom-theme-brightness"],
	"appearance:color-saturation": ["bloom-theme-saturation"],
	"appearance:background-brightness": ["bloom-theme-brightness"],
	"appearance:background-opacity": ["bloom-theme-opacity"],
	"appearance:background-blur": ["bloom-theme-blur"],
	"appearance:background-animated": ["bloom-theme-animated"],
	"appearance:edge-shine": ["bloom-edge-shine-enabled"],
	"appearance:screen-corners": ["bloom-corners-enabled"],
	"appearance:ui-font-scale": ["bloom-scale"],

	"notch:notch-behavior": ["bloom-notch-mode"],
	"notch:peek-delay": ["bloom-notch-edge-delay"],
	"notch:notch-displays": ["bloom-notch-monitors", "bloom-notch-monitor-ids", "bloom-notch-monitor-modes"],
	"notch:media-all-displays": ["bloom-notch-media-all-displays"],
	"notch:default-panel": ["bloom-notch-remember-panel", "bloom-notch-default-panel"],
	"notch:notch-wheel": ["bloom-notch-wheel-mode"],
	"notch:status-widgets": ["bloom-status-widgets"],
	"notch:status-always": ["bloom-notch-status-always"],
	"notch:privacy-dot": ["bloom-privacy-indicator"],
	"notch:offline-badge": ["bloom-notch-offline-badge"],
	"notch:notices": ["bloom-notice-charger", "bloom-notice-low-battery", "bloom-notice-devices", "bloom-notice-music", "bloom-notice-caps-lock"],
	"notch:calendar-timer": ["bloom-calendar-enabled"],
	"notch:notch-timer": ["bloom-notch-timer-enabled"],
	"notch:timer-sound": ["bloom-timer-sound-enabled"],
	"notch:monday-first-calendar": ["bloom-calendar-monday-first"],
	"notch:day-greeting": ["bloom-day-greeting"],
	"notch:command-center": ["bloom-notch-command-center-enabled"],
	"notch:control-buttons": ["bloom-control-buttons"],
	"notch:system-panel": ["bloom-notch-system-enabled"],
	"notch:connected-devices": ["bloom-notch-devices-enabled"],
	"notch:music-mode": ["bloom-music-mode-enabled"],
	"notch:media-layout": ["bloom-media-layout"],
	"notch:compact-mode": ["bloom-music-compact-notch"],
	"notch:visualizer": ["bloom-media-visualizer-enabled"],
	"notch:synced-lyrics": ["bloom-lyrics-enabled"],
	"notch:ambient-glow": ["bloom-media-ambience-enabled"],
	"notch:glow-color": ["bloom-notch-glow"],
	"notch:glow-reactive": ["bloom-notch-glow-reactive"],
	"notch:glow-always": ["bloom-notch-glow-always"],
	"notch:compact-glow": ["bloom-media-compact-glow-enabled"],
	"notch:notch-weather-panel": ["bloom-notch-weather-enabled"],
	"notch:weather-unit": ["bloom-temp-unit"],
	"notch:weather-wind": ["bloom-weather-wind-unit"],

	"dock:bloom-dock": ["bloom-dock-enabled"],
	"dock:behavior": ["bloom-dock-mode"],
	"dock:peek-delay": ["bloom-dock-edge-delay"],
	"dock:dock-displays": ["bloom-dock-monitors", "bloom-dock-monitor-ids", "bloom-dock-monitor-modes"],
	"dock:per-monitor-apps": ["bloom-dock-per-monitor-apps"],
	"dock:adaptive-mode": ["bloom-dock-adaptive"],
	"dock:icon-style": ["bloom-dock-icon-style", "bloom-dock-icon-tone"],
	"dock:active-app": ["bloom-dock-active-style"],
	"dock:start-menu-icon": ["bloom-start-icon"],
	"dock:dock-lens": ["bloom-dock-lens"],
	"dock:icon-only": ["bloom-dock-icon-only"],
	"dock:badges": ["bloom-dock-badges"],
	"dock:app-separator": ["bloom-dock-separator-enabled"],
	"dock:show-app-previews": ["bloom-dock-preview-enabled"],
	"dock:dock-live-preview": ["bloom-dock-live-preview"],
	"dock:dock-live-peek": ["bloom-dock-live-peek"],
	"dock:dock-flash-alerts": ["bloom-dock-flash-alerts"],
	"dock:dock-jumplist": ["bloom-dock-jumplist-enabled"],
	"dock:dock-middle-click": ["bloom-dock-middle-click"],
	"dock:dock-wheel-volume": ["bloom-dock-wheel-volume"],
	"dock:show-background-apps": ["bloom-dock-show-background-apps"],
	"dock:show-hidden-icons": ["bloom-dock-show-hidden-icons"],
	"dock:win-number-shortcuts": ["bloom-dock-win-number-enabled"],
	"dock:task-view": ["bloom-dock-task-view"],
	"dock:dock-extras": ["bloom-dock-extras-position"],
	"dock:drives": ["bloom-dock-extras-drives", "bloom-dock-extras-hidden-drives"],
	"dock:recycle-bin": ["bloom-dock-extras-recycle-bin"],
	"dock:special-folders": ["bloom-dock-extras-folders"],
	"dock:folder-stack": ["bloom-dock-folder-stack"],

	"overlays:volume-hud": ["bloom-volume-overlay-enabled"],
	"overlays:volume-position": ["bloom-volume-overlay-position"],
	"overlays:volume-edge-hover": ["bloom-volume-edge-enabled"],
	"overlays:brightness-hud": ["bloom-brightness-overlay-enabled"],
	"overlays:brightness-position": ["bloom-brightness-overlay-position"],
	"overlays:brightness-edge-hover": ["bloom-brightness-edge-enabled"],
	"overlays:overlay-edge-delay": ["bloom-overlay-edge-delay"],

	"tools:search-enabled": ["bloom-search-enabled"],
	"tools:search-hotkey": ["bloom-search-hotkey"],
	"tools:search-files": ["bloom-search-files"],
	"tools:search-engine": ["bloom-search-engine"],
	"tools:search-url": ["bloom-search-url"],
	"tools:reminders": ["bloom-reminders-enabled"],
	"tools:notes": ["bloom-notch-notes-enabled"],
	"tools:clipboard": ["bloom-notch-clipboard-enabled"],
	"tools:clipboard-persist": ["bloom-clipboard-persist"],
	"tools:captures": ["bloom-captures-enabled"],
	"tools:transfers": ["bloom-notch-transfers-enabled"],
	"tools:keep-items": ["bloom-shelf-persist"],
	"tools:agent-alerts": ["bloom-agent-alerts-enabled"]
};

/** The settings that turn on each panel of the Island, which always keeps one. */
export const PANEL_KEYS = [
	"bloom-calendar-enabled",
	"bloom-notch-command-center-enabled",
	"bloom-notch-devices-enabled",
	"bloom-notch-notes-enabled",
	"bloom-notch-clipboard-enabled",
	"bloom-notch-system-enabled",
	"bloom-notch-weather-enabled"
];

/** What the short Settings show; the options inside a row always come with it. */
export const ESSENTIAL = new Set([
	"general:language",
	"general:launch-at-login",
	"general:24-hour-time",
	"general:quit-bloom",
	"appearance:theme-mode",
	"appearance:ui-font-scale",
	"notch:notch-behavior",
	"notch:status-widgets",
	"notch:calendar-timer",
	"notch:command-center",
	"notch:music-mode",
	"notch:notch-weather-panel",
	"notch:weather-city",
	"dock:bloom-dock",
	"dock:behavior",
	"dock:icon-style",
	"dock:dock-lens",
	"dock:show-app-previews",
	"overlays:volume-hud",
	"overlays:brightness-hud",
	"tools:search-enabled",
	"tools:reminders",
	"tools:notes",
	"tools:clipboard"
]);

/** The one setting of a row that is only on or off; null for the rest. */
export function switchOf(id: string): string | null {
	const keys = ROW_SETTINGS[id];
	return keys?.length === 1 && /^(?:true|false)$/.test(defaultOf(keys[0]) ?? "") ? keys[0] : null;
}

/** "0.80" is "0.8", and what is not saved is worth its default. */
const same = (a: string, b: string) => a === b || (a !== "" && b !== "" && Number(a) === Number(b));

/** Of those settings, the ones away from their default, with the default. */
export function changedFrom(
	keys: readonly string[],
	saved: (key: string) => string | null
): Record<string, string> {
	const values: Record<string, string> = {};
	for (const key of keys) {
		const original = defaultOf(key);
		if (original !== null && !same(saved(key) ?? original, original)) values[key] = original;
	}
	return values;
}

/** Every setting of a tab. */
export const settingsOfTab = (tab: string) =>
	Object.entries(ROW_SETTINGS)
		.filter(([id]) => id.startsWith(`${tab}:`))
		.flatMap(([, keys]) => keys);
