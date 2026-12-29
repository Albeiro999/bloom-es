import { keywordScore, match, type Range } from "../search/rank";
import en from "../i18n/locales/en.json";
import { normalizeText, type SettingsTab } from "./types";

/** Something the search of Settings can take you to. */
export interface SettingsEntry {
	tab: SettingsTab;
	/** The data-preview-id of its row; none for the tab itself. */
	previewId?: string;
	/** i18n key of the row's title. */
	label: string;
	/** i18n key of what it does. */
	desc?: string;
	/** i18n key of its other names, when they are not in `settings.words`. */
	words?: string;
}

const row = (
	tab: SettingsTab,
	previewId: string | undefined,
	label: string,
	desc?: string
): SettingsEntry => ({ tab, previewId, label, desc });

/** One with its other names in `settings5b.words`, and its texts too unless they are given. */
const own = (
	tab: SettingsTab,
	previewId: string,
	label = `settings5b.rows.${previewId}.title`,
	desc = `settings5b.rows.${previewId}.desc`
): SettingsEntry => ({ tab, previewId, label, desc, words: `settings5b.words.${previewId}` });

/** The same, with everything in `platform6b`. */
const open = (tab: SettingsTab, previewId: string): SettingsEntry => ({
	tab,
	previewId,
	label: `platform6b.rows.${previewId}.title`,
	desc: `platform6b.rows.${previewId}.desc`,
	words: `platform6b.words.${previewId}`
});

/** Every tab and every row. tests/settingsIndex.test.ts compares it with the tabs. */
// oxfmt-ignore
export const SETTINGS_INDEX: readonly SettingsEntry[] = [
	row("whatsnew", undefined, "settings.tabs.whatsnew", "settings.plus.whatsNewCopy"),
	row("general", undefined, "settings.tabs.general", "ui.settings.theEssentialsForHowBloomStartsAndRuns"),
	row("appearance", undefined, "settings.tabs.appearance", "ui.settings.makeEverySurfaceFeelAtHomeOnYourDesktop"),
	row("notch", undefined, "settings.tabs.notch", "ui.settings.chooseWhatAppearsAtTheTopOfYourScreen"),
	row("dock", undefined, "settings.tabs.dock", "ui.settings.shapeTheTaskbarReplacementAroundYourWorkflow"),
	row("overlays", undefined, "settings.tabs.overlays", "ui.settings.keepQuickControlsVisibleOnlyWhenYouNeedThem"),
	row("tools", undefined, "settings.tabs.tools", "settings.plus.tools.copy"),
	row("about", undefined, "settings.tabs.about", "ui.settings.versionUpdatesAndYourSettingsData"),

	row("general", "language", "settings.general.language", "settings.general.languageDesc"),
	row("general", "launch-at-login", "settings.general.launchAtLogin", "settings.general.launchAtLoginDesc"),
	row("general", "24-hour-time", "settings.general.time24h", "settings.general.time24hDesc"),
	row("general", "low-battery-alert", "settings.general.lowBattery", "settings.plus.lowBatteryDesc"),
	row("general", "update-indicator", "settings.general.updateIndicator", "settings.general.updateIndicatorDesc"),
	row("general", "hide-from-capture", "settings.general.hideFromCapture", "settings.general.hideFromCaptureDesc"),
	row("general", "battery-saver-auto", "settings.general.batterySaver", "settings.general.batterySaverDesc"),
	row("general", "automatic-profiles", "settings.general.profiles", "settings.plus.profiles.desc"),
	row("general", "welcome-to-bloom", "settings.plus.setup.title", "settings.plus.setup.desc"),
	row("general", "restart-bloom", "settings.general.restart", "settings.general.restartDesc"),
	row("general", "reset-to-defaults", "settings.general.reset", "settings.general.resetDesc"),
	row("general", "quit-bloom", "settings.general.quit", "settings.general.quitDesc"),

	row("appearance", "themes", "settings.themes.title", "settings.themes.desc"),
	row("appearance", "theme-mode", "settings.plus.look.mode", "settings.plus.look.modeDesc"),
	row("appearance", "custom-theme-color", "settings.plus.look.color", "settings.plus.look.colorDesc"),
	row("appearance", "color-saturation", "settings.plus.look.saturation", "settings.plus.look.saturationDesc"),
	row("appearance", "background-brightness", "settings.plus.look.brightness", "settings.plus.look.brightnessDesc"),
	row("appearance", "background-opacity", "settings.plus.look.opacity", "settings.plus.look.opacityDesc"),
	row("appearance", "background-blur", "settings.plus.look.blur", "settings.plus.look.blurDesc"),
	row("appearance", "background-animated", "settings.plus.look.animated", "settings.plus.look.animatedDesc"),
	row("appearance", "edge-shine", "settings.plus.look.shine", "settings.plus.look.shineDesc"),
	row("appearance", "screen-corners", "settings.plus.look.corners", "settings.plus.look.cornersDesc"),
	row("appearance", "ui-font-scale", "settings.plus.look.size", "settings.plus.look.sizeDesc"),
	own("appearance", "look-styles", "styles16.studio.title", "styles16.studio.desc"),
	own("appearance", "look-material", "lookEngine.axis.material", "styles16.studio.materialDesc"),
	own("appearance", "look-geometry", "lookEngine.axis.geometry", "styles16.studio.geometryDesc"),
	own("appearance", "look-font", "lookEngine.axis.font", "styles16.studio.fontDesc"),
	own("appearance", "look-motion", "lookEngine.axis.motion", "styles16.studio.motionDesc"),
	own("appearance", "look-palettes", "lookEngine.axis.palette", "styles16.studio.mix"),
	own("appearance", "look-flowers", "settings5b.petals", "styles16.studio.flowers"),
	own("appearance", "flower-depth", "styles16.studio.depth", "styles16.studio.depthDesc"),
	own("appearance", "flower-living", "styles16.studio.living", "styles16.studio.livingDesc"),
	own("appearance", "icon-mask", "styles16.studio.mask", "styles16.studio.maskDesc"),
	own("appearance", "look-own", "styles16.studio.own", "styles16.studio.mix"),
	own("appearance", "weather-landscape", "styles16.landscape.title", "styles16.landscape.desc"),
	own("appearance", "backdrop-mode"),
	own("appearance", "circadian"),
	own("appearance", "weather-tint"),

	row("notch", "notch-behavior", "settings.notch.behavior"),
	row("notch", "peek-delay", "settings.notch.peekDelay", "settings.plus.peekDelayDesc"),
	row("notch", "default-panel", "settings.plus.opening.title", "settings.plus.opening.desc"),
	row("notch", "notch-wheel", "settings.notch.wheel", "settings.notch.wheelDesc"),
	row("notch", "status-widgets", "settings.plus.widgets.title"),
	row("notch", "status-always", "settings.plus.widgets.always", "settings.plus.widgets.alwaysDesc"),
	row("notch", "privacy-dot", "settings.plus.privacy.title", "settings.plus.privacy.desc"),
	row("notch", "offline-badge", "settings.notch.offlineBadge", "settings.notch.offlineBadgeDesc"),
	row("notch", "notices", "settings.notch.notices", "settings.notch.noticesDesc"),
	row("notch", "calendar-timer", "settings.notch.calendar", "settings.notch.calendarDesc"),
	row("notch", "notch-timer", "settings.notch.timer", "settings.notch.timerDesc"),
	row("notch", "timer-sound", "settings.notch.timerSound", "settings.notch.timerSoundDesc"),
	row("notch", "day-greeting", "settings.plus.day.title", "settings.plus.day.desc"),
	row("notch", "monday-first-calendar", "ui.notchTab.mondayFirstCalendar"),
	row("notch", "command-center", "ui.notchTab.commandCenter", "ui.notchTab.quickTogglesWiFiAndBluetooth"),
	row("notch", "control-buttons", "settings.plus.controls.title"),
	row("notch", "system-panel", "ui.notchTab.system", "ui.notchTab.systemPanelDesc"),
	row("notch", "connected-devices", "ui.notchTab.connectedDevices", "ui.notchTab.batteriesAndAudioOfYourConnectedDevices"),
	row("notch", "music-mode", "settings.notch.music", "settings.notch.musicDesc"),
	row("notch", "media-layout", "settings.notch.mediaLayout"),
	row("notch", "compact-mode", "settings.notch.compact", "settings.notch.compactDesc"),
	row("notch", "visualizer", "settings.notch.visualizer", "settings.notch.visualizerDesc"),
	row("notch", "synced-lyrics", "settings.plus.lyrics.title", "settings.plus.lyrics.desc"),
	row("notch", "ambient-glow", "settings.notch.glow", "settings.notch.glowDesc"),
	row("notch", "glow-color", "settings.plus.glow.color", "settings.notch.glow"),
	row("notch", "glow-reactive", "settings.notch.glowReactive", "settings.notch.glowReactiveDesc"),
	row("notch", "glow-always", "settings.notch.glowAlways", "settings.notch.glow"),
	row("notch", "compact-glow", "settings.notch.compactGlow", "settings.notch.compactGlowDesc"),
	row("notch", "notch-weather-panel", "settings.plus.weather.panel", "settings.plus.weather.desc"),
	row("notch", "weather-city", "settings.plus.weather.city", "settings.plus.weather.cityFor"),
	row("notch", "weather-my-city", "settings.plus.weather.find", "settings.plus.weather.findDesc"),
	row("notch", "weather-unit", "settings.plus.weather.unit"),
	row("notch", "weather-wind", "settings.plus.weather.wind"),
	own("notch", "island-place"),
	own("notch", "island-offset"),
	own("notch", "island-shape"),
	own("notch", "island-reserve-space"),
	own("notch", "clock-face"),
	own("notch", "oled-shift"),
	own("notch", "oled-dim"),
	own("notch", "app-notifications"),
	own("notch", "call-indicator"),
	own("notch", "privacy-ignored"),
	own("notch", "clipboard-images"),
	own("notch", "next-meeting"),
	own("notch", "ics-calendars"),
	own("notch", "world-clocks"),
	own("notch", "second-calendar"),
	own("notch", "focus-garden"),
	own("notch", "color-picker"),
	own("notch", "mirror"),
	own("notch", "ambient-sound"),
	own("notch", "teleprompter"),
	own("notch", "voice-notes"),
	own("notch", "shelf-actions"),
	own("notch", "shelf-shake"),
	own("notch", "visualizer-style"),
	own("notch", "closed-media"),
	own("notch", "swipe-media"),
	open("notch", "live-obs"),
	open("notch", "live-steam"),
	open("notch", "live-qbit"),
	open("notch", "agent-interactive"),
	open("notch", "desktop-widgets"),

	row("dock", "bloom-dock", "settings.dock.enabled", "settings.dock.enabledDesc"),
	row("dock", "behavior", "settings.dock.behavior"),
	row("dock", "peek-delay", "settings.notch.peekDelay", "settings.plus.peekDelayDesc"),
	row("dock", "adaptive-mode", "settings.dock.adaptive", "settings.dock.adaptiveDesc"),
	row("dock", "icon-style", "settings.dock.iconStyle", "settings.dock.iconStyleDesc"),
	row("dock", "active-app", "settings.dock.activeStyle", "settings.dock.activeStyleDesc"),
	row("dock", "start-menu-icon", "settings.dock.startIcon"),
	row("dock", "dock-lens", "settings.plus.dockLens.title", "settings.plus.dockLens.desc"),
	row("dock", "icon-only", "settings.dock.iconOnly", "settings.dock.iconOnlyDesc"),
	row("dock", "badges", "settings.dock.badges", "settings.dock.badgesDesc"),
	row("dock", "app-separator", "ui.dockTab.appSeparator", "ui.dockTab.showADividerBeforeUnpinnedApps"),
	row("dock", "show-app-previews", "settings.dock.previews", "settings.dock.previewsDesc"),
	row("dock", "dock-live-preview", "settings.dock.livePreview", "settings.dock.livePreviewDesc"),
	row("dock", "dock-live-peek", "settings.dock.livePeek", "settings.dock.livePeekDesc"),
	row("dock", "dock-flash-alerts", "settings.dock.flashAlerts", "settings.dock.flashAlertsDesc"),
	row("dock", "dock-jumplist", "settings.dock.jumplist", "settings.dock.jumplistDesc"),
	row("dock", "dock-middle-click", "settings.dock.middleClick"),
	row("dock", "dock-wheel-volume", "settings.dock.wheelVolume", "settings.dock.wheelVolumeDesc"),
	row("dock", "show-background-apps", "ui.dockTab.showBackgroundApps", "ui.dockTab.keepAppsInTheDockWhenTheyCloseToThe"),
	row("dock", "show-hidden-icons", "settings.dock.showHiddenIcons", "settings.dock.showHiddenIconsDesc"),
	row("dock", "win-number-shortcuts", "settings.dock.winNumber", "settings.dock.winNumberDesc"),
	row("dock", "dock-groups", "settings.dock.groups", "settings.dock.groupsDesc"),
	row("dock", "task-view", "ui.dock.taskView", "ui.dockTab.showTheTaskViewButtonBesideStart"),
	row("dock", "dock-extras", "ui.dockTab.dockExtras", "ui.dockTab.showDrivesFoldersAndTheRecycleBinBesideTheApps"),
	row("dock", "drives", "ui.dockTab.drives", "ui.dockTab.fixedRemovableAndConnectedNetworkDrives"),
	row("dock", "recycle-bin", "ui.dockTab.recycleBin"),
	row("dock", "special-folders", "ui.dockTab.specialFolders"),
	row("dock", "custom-folders", "ui.dockTab.customFolders", "ui.dockTab.addAnyFolderToTheExtrasSection"),
	row("dock", "folder-stack", "settings.dock.folderStack", "settings.dock.folderStackDesc"),
	own("dock", "dock-shape"),
	own("dock", "dock-radius"),
	own("dock", "dock-side"),
	own("dock", "dock-scale"),
	own("dock", "icon-pack"),
	own("dock", "lens-mode"),
	own("dock", "lens-peak"),
	own("dock", "dock-labels"),
	own("dock", "dock-aura"),
	own("dock", "dock-launch-anim"),
	own("dock", "badge-style"),
	own("dock", "swipe-preview"),
	own("dock", "dock-progress"),
	own("dock", "audio-badge"),
	own("dock", "minimize-fly"),
	own("dock", "alt-tab"),
	own("dock", "virtual-desktops"),
	own("dock", "workspaces"),
	own("dock", "dock-clock"),

	row("overlays", "volume-hud", "settings.overlays.volume", "settings.overlays.volumeDesc"),
	row("overlays", "volume-position", "settings.overlays.position", "settings.overlays.volume"),
	row("overlays", "volume-edge-hover", "settings.overlays.volumeEdge", "settings.overlays.volume"),
	row("overlays", "brightness-hud", "settings.overlays.brightness", "settings.overlays.brightnessDesc"),
	row("overlays", "brightness-position", "settings.overlays.position", "settings.overlays.brightness"),
	row("overlays", "brightness-edge-hover", "settings.overlays.brightnessEdge", "settings.overlays.brightness"),
	row("overlays", "overlay-edge-delay", "settings.overlays.edgeDelay", "settings.overlays.edgeDelayDesc"),
	own("overlays", "hud-layout"),
	own("overlays", "hud-edge"),
	own("overlays", "hud-meter"),

	row("tools", "search-enabled", "settings.plus.search.title", "settings.plus.search.desc"),
	row("tools", "search-hotkey", "settings.plus.search.hotkey", "settings.plus.search.hotkeyDesc"),
	row("tools", "search-files", "settings.plus.search.files", "settings.plus.search.filesDesc"),
	row("tools", "search-url", "settings.plus.search.url", "settings.plus.search.urlDesc"),
	row("tools", "search-engine", "settings.plus.search.engine"),
	row("tools", "reminders", "settings.plus.reminders.title", "settings.plus.reminders.desc"),
	row("tools", "notes", "settings.notch.notes", "settings.notch.notesDesc"),
	row("tools", "clipboard", "settings.notch.clipboard", "settings.notch.clipboardDesc"),
	row("tools", "clipboard-persist", "settings.notch.clipboardPersist", "settings.notch.clipboardPersistDesc"),
	row("tools", "captures", "settings.plus.captures.title", "settings.plus.captures.desc"),
	row("tools", "transfers", "settings.notch.transfers", "settings.notch.transfersDesc"),
	row("tools", "keep-items", "ui.notchTab.keepItems", "ui.notchTab.keepShelfItemsAfterBloomCloses"),
	row("tools", "agent-alerts", "agentIntegrations.group", "agentIntegrations.description"),
	own("tools", "search-win-key"),
	own("tools", "search-bookmarks"),
	own("tools", "hidden-outputs"),
	open("tools", "search-everything"),
	open("tools", "search-translate"),
	open("tools", "search-translate-url"),
	open("tools", "search-translate-key"),
	open("tools", "scripts"),
	open("tools", "open-api"),
	open("tools", "community-hub"),

	row("about", "about-check", "settings.plus.about.check", "settings.plus.about.checkDesc"),
	row("about", "about-download", "settings.plus.about.releases", "settings.plus.about.releasesDesc"),
	row("about", "about-privacy", "settings.privacy.title", "settings.privacy.desc"),
	row("about", "about-support", "settings.plus.about.report", "settings.plus.about.reportDesc"),
	row("about", "export-settings", "settings.about.export", "settings.about.exportDesc"),
	row("about", "import-settings", "settings.about.import", "settings.about.importDesc"),
	row("about", "full-backup", "settings.about.backup.title", "settings.about.backup.desc")
];

export interface SettingsHit {
	entry: SettingsEntry;
	label: string;
	desc: string;
	/** The letters of the label that match. */
	lit: Range[];
}

export interface SettingsGroup {
	tab: SettingsTab;
	hits: SettingsHit[];
}

/** What it does counts less than its name or what it is also called. */
const DESC_WEIGHT = 0.7;
/** Letters scattered along a name: only when nothing better was found. */
const LOOSE = 0.4;

/** What else people call a setting, without accents: in `settings.words` of each
 * language, where it is optional, and always in English too. */
export const wordsKey = ({ tab, previewId, words }: SettingsEntry) =>
	words ?? `settings.words.${tab}.${previewId ?? "tab"}`;

const inEnglish = (key: string) =>
	key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)?.[part], en) ?? "";

/** What people write around the name of a setting is left out: "cómo cambiar el idioma". */
function withoutAround(text: string, translate: (key: string) => string): string {
	const key = "settings.words.around";
	const around = new Set(`${translate(key)} ${inEnglish(key)}`.split(" "));
	const words = text.trim().split(/\s+/);
	// The last one stays: it may be only half written.
	const kept = words.filter(
		(word, i) => i === words.length - 1 || !around.has(normalizeText(word))
	);
	return kept.join(" ");
}

/** The settings that match, best first, gathered by tab. */
export function findSettings(
	text: string,
	translate: (key: string) => string,
	limit = 8
): SettingsGroup[] {
	const query = withoutAround(text, translate);
	const found = SETTINGS_INDEX.map((entry) => {
		const label = translate(entry.label);
		const desc = entry.desc ? translate(entry.desc) : "";
		const own = match(query, label);
		const words = wordsKey(entry);
		const known = `${label} ${translate(words)} ${inEnglish(words)} ${translate(`settings.tabs.${entry.tab}`)}`;
		const score = Math.max(
			own.score,
			keywordScore(query, known),
			DESC_WEIGHT * keywordScore(query, `${known} ${desc}`)
		);
		return { score, hit: { entry, label, desc, lit: own.ranges } };
	});
	const best = Math.max(...found.map(({ score }) => score));
	const hits = found
		.filter(({ score }) => score > (best > LOOSE ? LOOSE : 0))
		.sort((a, b) => b.score - a.score)
		.slice(0, limit);
	const groups = new Map<SettingsTab, SettingsHit[]>();
	for (const { hit } of hits) {
		groups.set(hit.entry.tab, [...(groups.get(hit.entry.tab) ?? []), hit]);
	}
	return [...groups].map(([tab, list]) => ({ tab, hits: list }));
}
