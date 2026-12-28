import { invoke } from "@tauri-apps/api/core";
import { availableMonitors } from "@tauri-apps/api/window";

/**
 * The settings a report may carry: what is on, sizes and choices from a list.
 * Whatever the user writes or picks from the PC (notes, reminders, city, folders,
 * programs, profiles) is not here, so a setting added later stays out too.
 */
const SHARED =
	"dock-enabled dock-mode dock-edge-delay dock-preview-enabled dock-show-hidden-icons dock-show-background-apps dock-icon-only dock-badges dock-icon-style dock-icon-tone dock-active-style dock-lens dock-separator-enabled dock-task-view dock-adaptive dock-win-number-enabled dock-extras-position dock-extras-drives dock-extras-recycle-bin dock-folder-stack start-icon profiles-enabled notch-mode notch-edge-delay privacy-indicator notch-status-always captures-enabled search-enabled search-hotkey search-engine search-files weather-enabled weather-ip-allowed notch-weather-enabled temp-unit calendar-enabled notch-timer-enabled timer-sound-enabled reminders-enabled day-greeting calendar-monday-first notch-command-center-enabled control-buttons notch-devices-enabled notch-system-enabled notch-notes-enabled notch-clipboard-enabled clipboard-persist music-mode-enabled music-compact-notch notch-remember-panel notch-default-panel notch-click-to-open shelf-persist media-layout lyrics-enabled media-ambience-enabled notch-glow notch-glow-reactive notch-glow-always notch-transfers-enabled media-compact-glow-enabled media-album-art-enabled visualizer-enabled media-visualizer-enabled volume-overlay-enabled volume-overlay-position volume-edge-enabled brightness-overlay-enabled brightness-overlay-position brightness-edge-enabled overlay-edge-delay theme-mode theme-color theme-opacity theme-blur theme-animated theme-saturation theme-brightness corners-enabled edge-shine-enabled scale low-battery-threshold focus-mode show-update-indicator time-format-24h agent-alerts-enabled language dock-flash-alerts dock-jumplist-enabled dock-wheel-volume dock-middle-click dock-live-preview dock-live-peek notch-wheel-mode notch-offline-badge notice-charger notice-low-battery notice-devices notice-music notice-caps-lock hide-from-capture battery-saver-auto weather-wind-unit".split(
		" "
	);

/** A word, a number, a color or a list of words: never a path or a sentence. */
const PLAIN = /^#?[\w.+-]+(,[\w-]+)*$/;

export interface SupportFacts {
	version: string;
	windows: string;
	webview: string;
	screens: { width: number; height: number; scale: number }[];
	settings: Record<string, unknown>;
	events?: string[];
}

/** What support needs to know about a PC, and nothing about its owner. */
export function supportReport({
	version,
	windows,
	webview,
	screens,
	settings,
	events
}: SupportFacts) {
	const lines = [
		`Bloom Plus ${version}`,
		`${windows}, WebView2 ${webview}`,
		screens
			.map(({ width, height, scale }) => `${width}×${height} @ ${Math.round(scale * 100)}%`)
			.join(", "),
		"",
		...SHARED.map((key) => [key, String(settings[`bloom-${key}`] ?? "")])
			.filter(([, value]) => PLAIN.test(value))
			.map(([key, value]) => `${key}: ${value}`)
	];
	if (events && events.length > 0) {
		lines.push("", "Recent events:", ...events);
	}
	return lines.join("\n");
}

interface ClientHints {
	getHighEntropyValues(hints: string[]): Promise<{
		platformVersion: string;
		fullVersionList: { brand: string; version: string }[];
	}>;
}

export async function gatherReport(version: string): Promise<string> {
	const { userAgentData } = navigator as Navigator & { userAgentData: ClientHints };
	const [{ platformVersion, fullVersionList }, monitors, settings, events] = await Promise.all([
		userAgentData.getHighEntropyValues(["platformVersion", "fullVersionList"]),
		availableMonitors(),
		invoke<Record<string, unknown>>("load_settings"),
		invoke<string[]>("recent_events").catch(() => [] as string[])
	]);
	return supportReport({
		version,
		// Windows 11 counts from 13 on.
		windows: `Windows ${parseInt(platformVersion, 10) >= 13 ? 11 : 10} (${platformVersion})`,
		webview: fullVersionList.find(({ brand }) => brand.includes("Edge"))?.version ?? "?",
		screens: monitors.map(({ size, scaleFactor }) => ({
			width: size.width,
			height: size.height,
			scale: scaleFactor
		})),
		settings,
		events
	});
}
