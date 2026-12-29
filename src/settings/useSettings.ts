import {
	getLocale,
	normalizeLanguageSetting,
	resolveLanguage,
	setLocale,
	t,
	useTranslation,
	type LanguageSetting
} from "../i18n";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { listen } from "../tauriEvent";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { getVersion } from "@tauri-apps/api/app";
import type { UpdateCheckResult } from "../updater";
import { getBootSettings } from "../hooks/settingsBus";
import { useSettingsSync } from "../hooks/useSettingsSync";
import { connectSettingWriter, settingNow, settleSettings } from "../hooks/useSettingStore";
import { saveSettings } from "../saveSettings";
import { errorMessage } from "../errorMessages";
import { settleRemovals } from "../hooks/useUndoableRemoval";
import { claimSearchHotkey, isHotkey } from "../searchHotkey";
import { hexToHsl, parseAnimated, parseBlur } from "../theme";
import { parseGlow, type NotchGlow } from "../notchGlow";
import { waitForPendingSaves } from "./pendingSaves";
import {
	changedFrom,
	defaultOf,
	PANEL_KEYS,
	ROW_SETTINGS,
	settingsOfTab,
	switchOf
} from "./rowSettings";
import { useSteady } from "./steady";
import { UndoStack, type Values } from "./undoStack";
import {
	addCustomFolder,
	removeCustomFolder,
	toggleEnabledFolder,
	toggleHiddenDrive,
	DEFAULT_ENABLED_FOLDERS
} from "../dockExtras";
import {
	parseActiveStyle,
	parseIconStyle,
	parseIconTone,
	type BloomIconTone,
	type DockActiveStyle,
	type DockIconStyle
} from "../dockIconStyle";
import { parseBadges } from "../dockBadges";
import type { AppInfo } from "../dockApps";
import {
	addGroupRaw,
	parseGroups,
	removeGroupRaw,
	updateGroupRaw,
	withGroupApps
} from "../dockGroups";
import {
	addProfileRaw,
	isProfileKey,
	NORMAL_PROFILE_ID,
	ownProfile,
	parseProfiles,
	patchProfileRaw,
	profileChanges,
	removeProfileRaw,
	serializeProfiles,
	setRulesRaw,
	TRIAL_PROFILE_ID,
	TRIAL_RULES,
	type Profile,
	type ProfileRule
} from "../profiles";
import {
	DEFAULT_CONTROL_BUTTONS,
	cleanControlButtons,
	SEARCH_ENGINES,
	SEARCH_HOTKEYS,
	type WidgetConfig
} from "./types";
import {
	asHudSide,
	BRIGHTNESS_POSITION_KEY,
	DEFAULT_BRIGHTNESS_SIDE,
	DEFAULT_VOLUME_SIDE,
	VOLUME_POSITION_KEY,
	type HudSide
} from "../hudSide";
import {
	NOTCH_MONITORS_KEY,
	NOTCH_MONITOR_IDS_KEY,
	DOCK_MONITORS_KEY,
	DOCK_MONITOR_IDS_KEY,
	DOCK_PER_MONITOR_APPS_KEY,
	NOTCH_MONITOR_MODES_KEY,
	DOCK_MONITOR_MODES_KEY,
	NOTCH_MEDIA_ALL_DISPLAYS_KEY,
	asMonitorSelectionMode,
	parseMonitorIds,
	serializeMonitorIds,
	parseMonitorModes,
	serializeMonitorModes,
	setMonitorModeOverride,
	sameMonitorId,
	type BehaviorMode,
	type MonitorModeOverrides,
	type MonitorSelectionMode
} from "../monitors";

/** Newer settings, kept as their stored strings. Value: the default. */
const EXTRAS = {
	"bloom-dock-flash-alerts": "true",
	"bloom-dock-jumplist-enabled": "true",
	"bloom-dock-wheel-volume": "false",
	"bloom-dock-middle-click": "new",
	"bloom-dock-live-preview": "true",
	"bloom-dock-live-peek": "false",
	"bloom-notch-wheel-mode": "panels",
	"bloom-notch-offline-badge": "true",
	"bloom-notice-charger": "true",
	"bloom-notice-low-battery": "true",
	"bloom-notice-devices": "true",
	"bloom-notice-music": "true",
	"bloom-notice-caps-lock": "true",
	"bloom-hide-from-capture": "false",
	"bloom-battery-saver-auto": "true",
	"bloom-weather-wind-unit": "auto"
} as const;
export type ExtraKey = keyof typeof EXTRAS;
const EXTRA_KEYS = Object.keys(EXTRAS) as ExtraKey[];

const NOTIFICATIONS_KEY = "bloom-notch-notifications-enabled";

/** For the full copy of About, which is not handed this hook. */
export const backupHooks = {
	flush: async () => true,
	reload: async () => {}
};

function readBool(val: string | null): boolean {
	return val === "true";
}

/** The value if it is one of `options`, otherwise the fallback. */
function pick<T extends string>(val: string | null, options: readonly T[], fallback: T): T {
	return options.find((option) => option === val) ?? fallback;
}

/** The notch panels a click can open. */
export type NotchPanelChoice =
	| "calendar"
	| "command-center"
	| "devices"
	| "notes"
	| "clipboard"
	| "system"
	| "weather";

function asPanelChoice(val: unknown): NotchPanelChoice {
	return val === "command-center" ||
		val === "devices" ||
		val === "notes" ||
		val === "clipboard" ||
		val === "system" ||
		val === "weather"
		? val
		: "calendar";
}

export interface RowSwitch {
	on: boolean;
	toggle: () => unknown;
}

/** How the search of a city goes. */
export type CitySearch = "idle" | "searching" | "found" | "empty" | "offline";

export function useSettings() {
	useTranslation();
	const [isLoaded, setIsLoaded] = useState(false);
	const [saveError, setSaveError] = useState(
		() => sessionStorage.getItem("bloom-settings-save-error") !== null
	);
	const [saveErrorDetail, setSaveErrorDetail] = useState(
		() => sessionStorage.getItem("bloom-settings-save-error-detail") || ""
	);
	const saveQueue = useRef<Promise<void>>(Promise.resolve());
	const saveFailed = useRef(false);
	// What a slider or the color picker goes through, waiting to be saved.
	const soon = useRef(new Map<string, string>());
	const soonTimer = useRef<number | undefined>(undefined);
	const saveSoonNow = useRef(() => {});
	const flushPendingSaves = useCallback(async () => {
		saveSoonNow.current();
		settleRemovals();
		await waitForPendingSaves(() => saveQueue.current);
		return !saveFailed.current;
	}, []);
	const [extras, setExtras] = useState(
		() =>
			Object.fromEntries(
				EXTRA_KEYS.map((key) => [key, localStorage.getItem(key) ?? EXTRAS[key]])
			) as Record<ExtraKey, string>
	);
	const keepExtra = (key: ExtraKey, value: string) =>
		setExtras((known) => ({ ...known, [key]: value }));
	const [autostart, setAutostart] = useState(false);
	// Without a value everything shows, as before there was a choice.
	const [advanced, setAdvanced] = useState(
		() => localStorage.getItem("bloom-settings-advanced") !== "false"
	);
	const [agentAlertsEnabled, setAgentAlertsEnabled] = useState(
		() => localStorage.getItem("bloom-agent-alerts-enabled") !== "false"
	);
	useEffect(() => {
		const unlisten = listen<boolean>("autostart-changed", ({ payload }) => setAutostart(payload));
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, []);
	const [weatherEnabled, setWeatherEnabled] = useState(true);
	// Bloom Plus features, all off until turned on here or in Novedades.
	const [searchEnabled, setSearchEnabled] = useState(false);
	const [searchHotkey, setSearchHotkey] = useState<string>(SEARCH_HOTKEYS[0]);
	const [searchEngine, setSearchEngine] = useState<string>(SEARCH_ENGINES[0]);
	const [searchUrl, setSearchUrl] = useState("");
	const [searchFiles, setSearchFiles] = useState(true);
	const [searchHotkeyNotice, setSearchHotkeyNotice] = useState<
		"in-use" | "invalid" | "replaced" | null
	>(null);
	const [remindersEnabled, setRemindersEnabled] = useState(false);
	const [dayGreeting, setDayGreeting] = useState(false);
	const [lyricsEnabled, setLyricsEnabled] = useState(false);
	const [notchWeatherEnabled, setNotchWeatherEnabled] = useState(false);
	const [privacyIndicator, setPrivacyIndicator] = useState(false);
	const [statusAlways, setStatusAlways] = useState(false);
	const [capturesEnabled, setCapturesEnabled] = useState(false);
	const [controlButtons, setControlButtons] = useState(DEFAULT_CONTROL_BUTTONS);
	const [dockLens, setDockLens] = useState(false);
	const [whatsNewSeen, setWhatsNewSeen] = useState("");
	const [calendarMondayFirst, setCalendarMondayFirst] = useState(false);
	const [calendarEnabled, setCalendarEnabled] = useState(true);
	const [controlsPanelEnabled, setControlsPanelEnabled] = useState(true);
	const [devicesPanelEnabled, setDevicesPanelEnabled] = useState(false);
	const [notesPanelEnabled, setNotesPanelEnabled] = useState(false);
	const [clipboardPanelEnabled, setClipboardPanelEnabled] = useState(false);
	const [systemPanelEnabled, setSystemPanelEnabled] = useState(false);
	const [timerSoundEnabled, setTimerSoundEnabled] = useState(
		() => localStorage.getItem("bloom-timer-sound-enabled") !== "false"
	);
	const [notchTimerEnabled, setNotchTimerEnabled] = useState(
		() => localStorage.getItem("bloom-notch-timer-enabled") === "true"
	);
	const [musicModeEnabled, setMusicModeEnabled] = useState(true);
	const [notchRememberPanel, setNotchRememberPanel] = useState(
		() =>
			(localStorage.getItem("bloom-notch-remember-panel") ??
				localStorage.getItem("bloom-notch-click-to-open")) !== "false"
	);
	const [notchDefaultPanel, setNotchDefaultPanel] = useState<NotchPanelChoice>(() =>
		asPanelChoice(localStorage.getItem("bloom-notch-default-panel"))
	);
	const [musicCompactNotch, setMusicCompactNotch] = useState(true);
	const [shelfPersist, setShelfPersist] = useState(
		() => localStorage.getItem("bloom-shelf-persist") === "true"
	);
	const [clipboardPersist, setClipboardPersist] = useState(
		() => localStorage.getItem("bloom-clipboard-persist") === "true"
	);
	const [volumeOverlayEnabled, setVolumeOverlayEnabled] = useState(true);
	const [volumeEdgeEnabled, setVolumeEdgeEnabled] = useState(
		() => localStorage.getItem("bloom-volume-edge-enabled") !== "false"
	);
	const [brightnessOverlayEnabled, setBrightnessOverlayEnabled] = useState(
		() => localStorage.getItem("bloom-brightness-overlay-enabled") !== "false"
	);
	const [brightnessEdgeEnabled, setBrightnessEdgeEnabled] = useState(
		() => localStorage.getItem("bloom-brightness-edge-enabled") !== "false"
	);
	const [volumeOverlayPosition, setVolumeOverlayPosition] = useState<HudSide>(() =>
		asHudSide(localStorage.getItem(VOLUME_POSITION_KEY), DEFAULT_VOLUME_SIDE)
	);
	const [brightnessOverlayPosition, setBrightnessOverlayPosition] = useState<HudSide>(() =>
		asHudSide(localStorage.getItem(BRIGHTNESS_POSITION_KEY), DEFAULT_BRIGHTNESS_SIDE)
	);
	const [mediaAmbienceEnabled, setMediaAmbienceEnabled] = useState(true);
	const [notchGlow, setNotchGlow] = useState<NotchGlow>(() =>
		parseGlow(localStorage.getItem("bloom-notch-glow"))
	);
	const [notchGlowReactive, setNotchGlowReactive] = useState(
		() => localStorage.getItem("bloom-notch-glow-reactive") === "true"
	);
	const [notchTransfersEnabled, setNotchTransfersEnabled] = useState(
		() => localStorage.getItem("bloom-notch-transfers-enabled") === "true"
	);
	const [notchGlowAlways, setNotchGlowAlways] = useState(
		() => localStorage.getItem("bloom-notch-glow-always") === "true"
	);
	const [mediaCompactGlowEnabled, setMediaCompactGlowEnabled] = useState(true);
	const [mediaVisualizerEnabled, setMediaVisualizerEnabled] = useState(
		() =>
			(localStorage.getItem("bloom-media-visualizer-enabled") ??
				localStorage.getItem("bloom-visualizer-enabled")) !== "false"
	);
	const [mediaLayout, setMediaLayout] = useState<"classic" | "compact">(
		() => (localStorage.getItem("bloom-media-layout") as "classic" | "compact") || "classic"
	);
	const [notchMonitors, setNotchMonitors] = useState<MonitorSelectionMode>(() =>
		asMonitorSelectionMode(localStorage.getItem(NOTCH_MONITORS_KEY))
	);
	const [notchMonitorIds, setNotchMonitorIds] = useState<string[]>(() =>
		parseMonitorIds(localStorage.getItem(NOTCH_MONITOR_IDS_KEY))
	);
	const [notchMonitorModes, setNotchMonitorModes] = useState<MonitorModeOverrides>(() =>
		parseMonitorModes(localStorage.getItem(NOTCH_MONITOR_MODES_KEY))
	);
	const [notchMediaAllDisplays, setNotchMediaAllDisplays] = useState(
		() => localStorage.getItem(NOTCH_MEDIA_ALL_DISPLAYS_KEY) !== "false"
	);
	const [cornersEnabled, setCornersEnabled] = useState(
		() => localStorage.getItem("bloom-corners-enabled") === "true"
	);
	const [edgeShineEnabled, setEdgeShineEnabled] = useState(
		() => localStorage.getItem("bloom-edge-shine-enabled") !== "false"
	);
	const [showUpdateIndicator, setShowUpdateIndicator] = useState(
		() => localStorage.getItem("bloom-show-update-indicator") !== "false"
	);
	const [timeFormat24h, setTimeFormat24h] = useState(
		() => localStorage.getItem("bloom-time-format-24h") === "true"
	);
	const [tempUnitFahrenheit, setTempUnitFahrenheit] = useState(false);
	const [cityName, setCityName] = useState("");
	const [citySearchResults, setCitySearchResults] = useState<
		Array<{ name: string; country: string; latitude: number; longitude: number }>
	>([]);
	const [showCityDropdown, setShowCityDropdown] = useState(false);
	const [citySearch, setCitySearch] = useState<CitySearch>("idle");
	const [cityRetry, setCityRetry] = useState(0);
	// Only search when the user types; programmatic city updates (load, select,
	// external sync) must not reopen the dropdown.
	const citySearchArmedRef = useRef(false);
	const setCityQuery = useCallback((value: string) => {
		citySearchArmedRef.current = true;
		setCityName(value);
	}, []);
	const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({
		left: ["weather"],
		right: ["battery"]
	});
	// `bloom-weather-enabled` was a switch of its own; now the widget is the switch.
	const shownWidgets = useMemo(() => {
		if (weatherEnabled) return statusWidgets;
		const other = (id: string) => id !== "weather";
		return { left: statusWidgets.left.filter(other), right: statusWidgets.right.filter(other) };
	}, [statusWidgets, weatherEnabled]);
	const [dockEnabled, setDockEnabled] = useState(true);
	const [dockPreviewEnabled, setDockPreviewEnabled] = useState(true);
	const [dockIconOnly, setDockIconOnly] = useState(
		() => localStorage.getItem("bloom-dock-icon-only") === "true"
	);
	const [dockIconStyle, setDockIconStyle] = useState<DockIconStyle>(() =>
		parseIconStyle(localStorage.getItem("bloom-dock-icon-style"))
	);
	const [dockActiveStyle, setDockActiveStyle] = useState<DockActiveStyle>(() =>
		parseActiveStyle(localStorage.getItem("bloom-dock-active-style"))
	);
	const [dockIconTone, setDockIconTone] = useState<BloomIconTone>(() =>
		parseIconTone(localStorage.getItem("bloom-dock-icon-tone"))
	);
	const [dockBadges, setDockBadges] = useState(() =>
		parseBadges(localStorage.getItem("bloom-dock-badges"))
	);
	const [dockShowBackgroundApps, setDockShowBackgroundApps] = useState(
		() => localStorage.getItem("bloom-dock-show-background-apps") !== "false"
	);
	const [dockMonitors, setDockMonitors] = useState<MonitorSelectionMode>(() =>
		asMonitorSelectionMode(localStorage.getItem(DOCK_MONITORS_KEY))
	);
	const [dockMonitorIds, setDockMonitorIds] = useState<string[]>(() =>
		parseMonitorIds(localStorage.getItem(DOCK_MONITOR_IDS_KEY))
	);
	const [dockMonitorModes, setDockMonitorModes] = useState<MonitorModeOverrides>(() =>
		parseMonitorModes(localStorage.getItem(DOCK_MONITOR_MODES_KEY))
	);
	const [dockPerMonitorApps, setDockPerMonitorApps] = useState(
		() => localStorage.getItem(DOCK_PER_MONITOR_APPS_KEY) !== "false"
	);
	const [dockShowHiddenIcons, setDockShowHiddenIcons] = useState(
		() => localStorage.getItem("bloom-dock-show-hidden-icons") === "true"
	);
	const [dockSeparatorEnabled, setDockSeparatorEnabled] = useState(
		() => localStorage.getItem("bloom-dock-separator-enabled") !== "false"
	);
	const [startIcon, setStartIcon] = useState(
		() => localStorage.getItem("bloom-start-icon") || "default"
	);
	const [dockAdaptive, setDockAdaptive] = useState(
		() => localStorage.getItem("bloom-dock-adaptive") === "true"
	);
	const [dockWinNumberEnabled, setDockWinNumberEnabled] = useState(
		() => localStorage.getItem("bloom-dock-win-number-enabled") !== "false"
	);
	const [dockExtrasPosition, setDockExtrasPosition] = useState(
		() => localStorage.getItem("bloom-dock-extras-position") || "off"
	);
	const [dockExtrasDrives, setDockExtrasDrives] = useState(
		() => localStorage.getItem("bloom-dock-extras-drives") !== "false"
	);
	const [dockExtrasHiddenDrives, setDockExtrasHiddenDrives] = useState(
		() => localStorage.getItem("bloom-dock-extras-hidden-drives") || ""
	);
	const [dockExtrasRecycleBin, setDockExtrasRecycleBin] = useState(
		() => localStorage.getItem("bloom-dock-extras-recycle-bin") !== "false"
	);
	// Off unless turned on, so existing docks don't change.
	const [dockTaskView, setDockTaskView] = useState(
		() => localStorage.getItem("bloom-dock-task-view") === "true"
	);
	const [dockFolderStack, setDockFolderStack] = useState(
		() => localStorage.getItem("bloom-dock-folder-stack") === "true"
	);
	const [dockExtrasFolders, setDockExtrasFolders] = useState(
		() => localStorage.getItem("bloom-dock-extras-folders") ?? DEFAULT_ENABLED_FOLDERS
	);
	const [dockExtrasCustomFolders, setDockExtrasCustomFolders] = useState(
		() => localStorage.getItem("bloom-dock-extras-custom-folders") || "[]"
	);
	const [dockGroups, setDockGroups] = useState(
		() => localStorage.getItem("bloom-dock-groups") || "[]"
	);
	const [profilesEnabled, setProfilesEnabled] = useState(
		() => localStorage.getItem("bloom-profiles-enabled") === "true"
	);
	const [profiles, setProfiles] = useState(() => localStorage.getItem("bloom-profiles") || "[]");
	// The newest raw JSON, for handlers that await: the backend can change it meanwhile.
	const profilesRef = useRef(profiles);
	profilesRef.current = profiles;
	const [profileActive, setProfileActive] = useState(
		() => localStorage.getItem("bloom-profile-active") || ""
	);
	const [dockMode, setDockMode] = useState(() => {
		// "smart" is the fresh-install default — keep in step with App.tsx,
		// Dock.tsx, and the backend fallback in commands.rs.
		const raw = localStorage.getItem("bloom-dock-mode") || "smart";
		return raw === "auto-hide" ? "smart" : raw;
	});
	const [dockEdgeDelay, setDockEdgeDelay] = useState(() => {
		const val = localStorage.getItem("bloom-dock-edge-delay");
		return val !== null ? parseInt(val) : 200;
	});
	const [notchMode, setNotchMode] = useState("fixed");
	const [notchEdgeDelay, setNotchEdgeDelay] = useState(() => {
		const val = localStorage.getItem("bloom-notch-edge-delay");
		return val !== null ? parseInt(val) : 200;
	});
	const [overlayEdgeDelay, setOverlayEdgeDelay] = useState(() => {
		const val = localStorage.getItem("bloom-overlay-edge-delay");
		return val !== null ? parseInt(val) : 300;
	});
	const [lowBatteryThreshold, setLowBatteryThreshold] = useState(20);
	const [updateStatus, setUpdateStatus] = useState<
		"idle" | "checking" | "available" | "uptodate" | "error" | "downloading" | "installing"
	>("idle");
	const [updateVersion, setUpdateVersion] = useState("");
	const [appVersion, setAppVersion] = useState("");
	const [autoUpdate, setAutoUpdate] = useState(
		() => localStorage.getItem("bloom-auto-update") === "true"
	);
	const [scale, setScale] = useState(() =>
		parseFloat(localStorage.getItem("bloom-scale") || "1.0")
	);
	const [themeMode, setThemeMode] = useState(
		() => localStorage.getItem("bloom-theme-mode") || "dark"
	);
	const [themeColor, setThemeColor] = useState(
		() => localStorage.getItem("bloom-theme-color") || "#007aff"
	);
	const [themeOpacity, setThemeOpacity] = useState(() => {
		const val = localStorage.getItem("bloom-theme-opacity");
		return val !== null ? parseFloat(val) : 0.8;
	});
	const [themeBlur, setThemeBlur] = useState(() =>
		parseBlur(localStorage.getItem("bloom-theme-blur"))
	);
	const [themeAnimated, setThemeAnimated] = useState(() =>
		parseAnimated(localStorage.getItem("bloom-theme-animated"))
	);
	const [themeSaturation, setThemeSaturation] = useState(() => {
		const val = localStorage.getItem("bloom-theme-saturation");
		return val !== null ? parseFloat(val) : 0.5;
	});
	const [themeBrightness, setThemeBrightness] = useState(() => {
		const val = localStorage.getItem("bloom-theme-brightness");
		return val !== null ? parseFloat(val) : 0.15;
	});
	const [exportStatus, setExportStatus] = useState<"idle" | "exporting" | "success" | "error">(
		"idle"
	);
	const [importStatus, setImportStatus] = useState<"idle" | "importing" | "success" | "error">(
		"idle"
	);
	const [language, setLanguage] = useState<LanguageSetting>(() =>
		normalizeLanguageSetting(localStorage.getItem("bloom-language"))
	);

	// ── Load all settings from backend + localStorage ──
	const loadAllSettings = useCallback(async (known = getBootSettings()) => {
		try {
			const settings = known ?? (await invoke<Record<string, unknown>>("load_settings"));
			const getVal = (key: string) => {
				const val = settings[key];
				if (val !== undefined && val !== null) return String(val);
				return localStorage.getItem(key);
			};

			const apply = <T>(
				val: string | null,
				setter: (v: T) => void,
				transform: (v: string) => T
			) => {
				if (val !== null) setter(transform(val));
			};

			for (const key of EXTRA_KEYS) apply(getVal(key), (v: string) => keepExtra(key, v), String);
			apply(getVal("bloom-weather-enabled"), setWeatherEnabled, readBool);
			apply(getVal("bloom-settings-advanced"), setAdvanced, (v) => v !== "false");
			apply(getVal("bloom-agent-alerts-enabled"), setAgentAlertsEnabled, readBool);
			apply(getVal("bloom-calendar-enabled"), setCalendarEnabled, readBool);
			apply(getVal("bloom-calendar-monday-first"), setCalendarMondayFirst, readBool);
			apply(getVal("bloom-notch-command-center-enabled"), setControlsPanelEnabled, readBool);
			apply(getVal("bloom-notch-devices-enabled"), setDevicesPanelEnabled, readBool);
			apply(getVal("bloom-notch-notes-enabled"), setNotesPanelEnabled, readBool);
			apply(getVal("bloom-notch-clipboard-enabled"), setClipboardPanelEnabled, readBool);
			apply(getVal("bloom-clipboard-persist"), setClipboardPersist, readBool);
			apply(getVal("bloom-notch-system-enabled"), setSystemPanelEnabled, readBool);
			apply(getVal("bloom-timer-sound-enabled"), setTimerSoundEnabled, readBool);
			apply(getVal("bloom-notch-timer-enabled"), setNotchTimerEnabled, readBool);
			apply(getVal("bloom-music-mode-enabled"), setMusicModeEnabled, readBool);
			apply(
				getVal("bloom-notch-remember-panel") ?? getVal("bloom-notch-click-to-open"),
				setNotchRememberPanel,
				readBool
			);
			apply(getVal("bloom-notch-default-panel"), setNotchDefaultPanel, asPanelChoice);
			apply(getVal("bloom-music-compact-notch"), setMusicCompactNotch, readBool);
			apply(getVal("bloom-shelf-persist"), setShelfPersist, readBool);
			apply(getVal("bloom-volume-overlay-enabled"), setVolumeOverlayEnabled, readBool);
			apply(getVal("bloom-brightness-overlay-enabled"), setBrightnessOverlayEnabled, readBool);
			apply(getVal("bloom-media-ambience-enabled"), setMediaAmbienceEnabled, readBool);
			apply(getVal("bloom-notch-glow"), setNotchGlow, parseGlow);
			apply(getVal("bloom-notch-glow-reactive"), setNotchGlowReactive, readBool);
			apply(getVal("bloom-notch-glow-always"), setNotchGlowAlways, readBool);
			apply(getVal("bloom-notch-transfers-enabled"), setNotchTransfersEnabled, readBool);
			apply(getVal("bloom-media-compact-glow-enabled"), setMediaCompactGlowEnabled, readBool);
			apply(
				getVal("bloom-media-visualizer-enabled") ?? getVal("bloom-visualizer-enabled"),
				setMediaVisualizerEnabled,
				readBool
			);
			apply(getVal("bloom-media-layout"), setMediaLayout, (v) => (v === "compact" ? v : "classic"));
			apply(getVal("bloom-corners-enabled"), setCornersEnabled, readBool);
			setEdgeShineEnabled(getVal("bloom-edge-shine-enabled") !== "false");
			apply(getVal("bloom-time-format-24h"), setTimeFormat24h, readBool);
			apply(getVal("bloom-show-update-indicator"), setShowUpdateIndicator, readBool);
			apply(getVal("bloom-auto-update"), setAutoUpdate, readBool);
			apply(getVal("bloom-volume-edge-enabled"), setVolumeEdgeEnabled, readBool);
			apply(getVal("bloom-brightness-edge-enabled"), setBrightnessEdgeEnabled, readBool);
			apply(getVal(VOLUME_POSITION_KEY), setVolumeOverlayPosition, (v) =>
				asHudSide(v, DEFAULT_VOLUME_SIDE)
			);
			apply(getVal(BRIGHTNESS_POSITION_KEY), setBrightnessOverlayPosition, (v) =>
				asHudSide(v, DEFAULT_BRIGHTNESS_SIDE)
			);
			apply(getVal("bloom-search-enabled"), setSearchEnabled, readBool);
			apply(getVal("bloom-search-hotkey"), setSearchHotkey, (v) =>
				isHotkey(v) ? v : SEARCH_HOTKEYS[0]
			);
			apply(getVal("bloom-search-url"), setSearchUrl, (v) => v);
			apply(getVal("bloom-search-engine"), setSearchEngine, (v) =>
				pick(v, SEARCH_ENGINES, SEARCH_ENGINES[0])
			);
			apply(getVal("bloom-search-files"), setSearchFiles, (v) => v !== "false");
			apply(getVal("bloom-reminders-enabled"), setRemindersEnabled, readBool);
			apply(getVal("bloom-day-greeting"), setDayGreeting, readBool);
			apply(getVal("bloom-lyrics-enabled"), setLyricsEnabled, readBool);
			apply(getVal("bloom-notch-weather-enabled"), setNotchWeatherEnabled, readBool);
			apply(getVal("bloom-privacy-indicator"), setPrivacyIndicator, readBool);
			apply(getVal("bloom-notch-status-always"), setStatusAlways, readBool);
			apply(getVal("bloom-captures-enabled"), setCapturesEnabled, readBool);
			apply(getVal("bloom-control-buttons"), setControlButtons, cleanControlButtons);
			apply(getVal("bloom-dock-lens"), setDockLens, readBool);
			apply(getVal("bloom-whats-new-seen"), setWhatsNewSeen, (v) => v);
			apply(getVal("bloom-dock-enabled"), setDockEnabled, readBool);
			apply(getVal("bloom-dock-preview-enabled"), setDockPreviewEnabled, readBool);
			setDockShowBackgroundApps(getVal("bloom-dock-show-background-apps") !== "false");
			apply(getVal(NOTCH_MONITORS_KEY), setNotchMonitors, asMonitorSelectionMode);
			apply(getVal(NOTCH_MONITOR_IDS_KEY), setNotchMonitorIds, parseMonitorIds);
			apply(getVal(NOTCH_MONITOR_MODES_KEY), setNotchMonitorModes, parseMonitorModes);
			apply(getVal(DOCK_MONITORS_KEY), setDockMonitors, asMonitorSelectionMode);
			apply(getVal(DOCK_MONITOR_IDS_KEY), setDockMonitorIds, parseMonitorIds);
			apply(getVal(DOCK_MONITOR_MODES_KEY), setDockMonitorModes, parseMonitorModes);
			setDockPerMonitorApps(getVal(DOCK_PER_MONITOR_APPS_KEY) !== "false");
			setNotchMediaAllDisplays(getVal(NOTCH_MEDIA_ALL_DISPLAYS_KEY) !== "false");
			setDockShowHiddenIcons(getVal("bloom-dock-show-hidden-icons") === "true");
			apply(getVal("bloom-dock-icon-only"), setDockIconOnly, readBool);
			apply(getVal("bloom-dock-icon-style"), setDockIconStyle, parseIconStyle);
			apply(getVal("bloom-dock-active-style"), setDockActiveStyle, parseActiveStyle);
			apply(getVal("bloom-dock-icon-tone"), setDockIconTone, parseIconTone);
			apply(getVal("bloom-dock-badges"), setDockBadges, parseBadges);
			apply(getVal("bloom-dock-separator-enabled"), setDockSeparatorEnabled, readBool);
			apply(getVal("bloom-start-icon"), setStartIcon, (v) => v);
			apply(getVal("bloom-dock-adaptive"), setDockAdaptive, readBool);
			apply(getVal("bloom-dock-win-number-enabled"), setDockWinNumberEnabled, readBool);
			apply(getVal("bloom-dock-extras-position"), setDockExtrasPosition, (v) => v);
			apply(getVal("bloom-dock-extras-drives"), setDockExtrasDrives, readBool);
			apply(getVal("bloom-dock-extras-recycle-bin"), setDockExtrasRecycleBin, readBool);
			apply(getVal("bloom-dock-task-view"), setDockTaskView, readBool);
			apply(getVal("bloom-dock-folder-stack"), setDockFolderStack, readBool);
			apply(getVal("bloom-dock-extras-hidden-drives"), setDockExtrasHiddenDrives, (v) => v);
			apply(getVal("bloom-dock-extras-folders"), setDockExtrasFolders, (v) => v);
			apply(getVal("bloom-dock-extras-custom-folders"), setDockExtrasCustomFolders, (v) => v);
			apply(getVal("bloom-dock-groups"), setDockGroups, (v) => v || "[]");
			apply(getVal("bloom-profiles-enabled"), setProfilesEnabled, readBool);
			apply(getVal("bloom-profiles"), setProfiles, (v) => v || "[]");
			apply(getVal("bloom-profile-active"), setProfileActive, (v) => v);

			apply(getVal("bloom-temp-unit"), setTempUnitFahrenheit, (v) => v === "fahrenheit");
			apply(getVal("bloom-scale"), setScale, parseFloat);
			apply(getVal("bloom-low-battery-threshold"), setLowBatteryThreshold, parseInt);

			apply(getVal("bloom-notch-mode"), setNotchMode, (v) => (v === "auto-hide" ? "smart" : v));
			apply(getVal("bloom-notch-edge-delay"), setNotchEdgeDelay, parseInt);
			apply(getVal("bloom-dock-mode"), setDockMode, (v) => (v === "auto-hide" ? "smart" : v));
			apply(getVal("bloom-dock-edge-delay"), setDockEdgeDelay, parseInt);
			apply(getVal("bloom-overlay-edge-delay"), setOverlayEdgeDelay, parseInt);

			const savedCity = getVal("bloom-weather-city");
			if (savedCity) setCityName(savedCity);

			const savedLanguage = normalizeLanguageSetting(getVal("bloom-language"));
			setLanguage(savedLanguage);
			setLocale(resolveLanguage(savedLanguage));

			apply(getVal("bloom-theme-mode"), setThemeMode, (v) => v);
			apply(getVal("bloom-theme-color"), setThemeColor, (v) => v);
			apply(getVal("bloom-theme-opacity"), setThemeOpacity, parseFloat);
			apply(getVal("bloom-theme-blur"), setThemeBlur, parseBlur);
			apply(getVal("bloom-theme-animated"), setThemeAnimated, parseAnimated);
			apply(getVal("bloom-theme-saturation"), setThemeSaturation, parseFloat);
			apply(getVal("bloom-theme-brightness"), setThemeBrightness, parseFloat);

			const widgetsVal = getVal("bloom-status-widgets");
			if (widgetsVal) {
				try {
					const parsed = JSON.parse(widgetsVal);
					if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
						setStatusWidgets(parsed);
					}
				} catch {}
			}
		} catch (e) {
			console.error("Failed to load settings:", e);
		}
		// Also reveal the controls on failure, so a load error cannot trap the
		// user behind the opening indicator. A stale-mirror reload returns above.
		setIsLoaded(true);
	}, []);

	// The file write is authoritative. Serialize controls that change several
	// settings, and update the local mirror only after the backend confirms the
	// write. A failed save reloads the page from persisted values and leaves a
	// visible error instead of keeping an optimistic control value on screen.
	const saveSetting = (key: string, value: string | null): Promise<boolean> => {
		saveSoonNow.current();
		return enqueueSave({ [key]: value }, () => invoke<void>("save_setting", { key, value }));
	};

	/** For what changes on every frame of a drag: the last value, every 80 ms at most. */
	const saveSoon = (entries: Record<string, string>) => {
		for (const [key, value] of Object.entries(entries)) soon.current.set(key, value);
		soonTimer.current ??= window.setTimeout(() => saveSoonNow.current(), 80);
	};
	saveSoonNow.current = () => {
		window.clearTimeout(soonTimer.current);
		soonTimer.current = undefined;
		if (!soon.current.size) return;
		const entries = Object.fromEntries(soon.current);
		soon.current.clear();
		void enqueueSave(entries, () => saveSettings(entries), "moving");
	};
	/** A value on its way back from being saved is older than the one in hand. */
	const unlessMoving =
		<T>(key: string, set: (value: T) => void) =>
		(value: T) => {
			if (!soon.current.has(key)) set(value);
		};

	// What changes with a profile in effect is kept in it, or in Normal when the
	// user prefers: left out of both, it would be lost at the next change of profile.
	const [profileTarget, setProfileTarget] = useState<"profile" | "normal">("profile");
	const keepInProfile = useRef(async (_entries: Record<string, string | null>) => {});
	keepInProfile.current = async (entries) => {
		const own = profilesEnabled && ownProfile(profileActive);
		if (!own || !Object.keys(entries).some(isProfileKey)) return;
		const id = profileTarget === "normal" ? NORMAL_PROFILE_ID : own;
		const next = patchProfileRaw(profilesRef.current, id, entries);
		profilesRef.current = next;
		setProfiles(next);
		await invoke("save_setting", { key: "bloom-profiles", value: next });
		localStorage.setItem("bloom-profiles", next);
	};

	const undoStack = useRef(new UndoStack());
	const [canUndo, setCanUndo] = useState(false);

	const enqueueSave = (
		entries: Record<string, string | null>,
		write: () => Promise<void>,
		undoable: boolean | "moving" = true
	): Promise<boolean> => {
		const operation = saveQueue.current.then(async () => {
			if (saveFailed.current) return false;
			const before: Values = {};
			for (const [key, value] of Object.entries(entries)) {
				const now = localStorage.getItem(key);
				if (now !== value) before[key] = now;
			}
			try {
				await write();
			} catch (error) {
				console.error(`Failed to save ${Object.keys(entries).join(", ")}:`, error);
				saveFailed.current = true;
				sessionStorage.setItem("bloom-settings-save-error", "true");
				const detail = errorMessage(error, "");
				sessionStorage.setItem("bloom-settings-save-error-detail", detail);
				setSaveErrorDetail(detail);
				setSaveError(true);
				window.setTimeout(() => window.location.reload(), 0);
				return false;
			}
			try {
				for (const [key, value] of Object.entries(entries)) {
					if (value === null) localStorage.removeItem(key);
					else localStorage.setItem(key, value);
				}
				sessionStorage.removeItem("bloom-settings-save-error");
				sessionStorage.removeItem("bloom-settings-save-error-detail");
			} catch (error) {
				// The file is saved; a mirror failure must not be reported as a failed write.
				console.warn("Settings mirror update failed:", error);
			}
			settleSettings(entries);
			if (undoable) undoStack.current.push(before, Date.now(), undoable === "moving");
			await keepInProfile.current(entries).catch(console.error);
			setCanUndo(undoStack.current.size > 0);
			setSaveError(false);
			return true;
		});
		saveQueue.current = operation.then(() => {});
		return operation;
	};

	// Coordinates only need the backend settings file. Keep them out of the
	// browser's localStorage mirror while preserving the same queued/error path.
	const saveLocation = (
		key: "bloom-weather-lat" | "bloom-weather-lon",
		value: string | null
	): Promise<boolean> => {
		const operation = saveQueue.current.then(async () => {
			if (saveFailed.current) return false;
			try {
				await invoke<void>("save_setting", { key, value });
			} catch (error) {
				console.error(`Failed to save ${key}:`, error);
				saveFailed.current = true;
				sessionStorage.setItem("bloom-settings-save-error", "true");
				const detail = errorMessage(error, "");
				sessionStorage.setItem("bloom-settings-save-error-detail", detail);
				setSaveErrorDetail(detail);
				setSaveError(true);
				window.setTimeout(() => window.location.reload(), 0);
				return false;
			}
			try {
				localStorage.removeItem(key);
				sessionStorage.removeItem("bloom-settings-save-error");
				sessionStorage.removeItem("bloom-settings-save-error-detail");
			} catch (error) {
				console.warn("Settings mirror cleanup failed:", error);
			}
			setSaveError(false);
			return true;
		});
		saveQueue.current = operation.then(() => {});
		return operation;
	};

	const dismissSaveError = () => {
		sessionStorage.removeItem("bloom-settings-save-error");
		sessionStorage.removeItem("bloom-settings-save-error-detail");
		setSaveErrorDetail("");
		setSaveError(false);
	};

	// ── Initialize on mount ──
	useEffect(() => {
		loadAllSettings();

		isEnabled()
			.then(setAutostart)
			.catch(() => {});

		getVersion()
			.then((ver) => setAppVersion(ver || "3.1.2"))
			.catch(() => setAppVersion("3.1.2"));

		checkForUpdates(false);
	}, []);

	// ── Sync settings from other windows ──
	useSettingsSync({
		...Object.fromEntries(
			EXTRA_KEYS.map((key) => [
				key,
				{
					set: (value: unknown) => keepExtra(key, String(value)),
					defaultValue: EXTRAS[key]
				}
			])
		),
		"bloom-agent-alerts-enabled": { set: setAgentAlertsEnabled, defaultValue: true },
		"bloom-settings-advanced": { set: setAdvanced, defaultValue: true },
		"bloom-dock-mode": {
			set: (v) => setDockMode(v === "auto-hide" ? "smart" : v),
			defaultValue: "smart"
		},
		"bloom-dock-edge-delay": {
			set: unlessMoving("bloom-dock-edge-delay", setDockEdgeDelay),
			defaultValue: 200
		},
		"bloom-notch-mode": {
			set: (v) => setNotchMode(v === "auto-hide" ? "smart" : v),
			defaultValue: "fixed"
		},
		"bloom-notch-edge-delay": {
			set: unlessMoving("bloom-notch-edge-delay", setNotchEdgeDelay),
			defaultValue: 200
		},
		"bloom-overlay-edge-delay": {
			set: unlessMoving("bloom-overlay-edge-delay", setOverlayEdgeDelay),
			defaultValue: 300
		},
		"bloom-dock-enabled": { set: setDockEnabled, defaultValue: true },
		"bloom-dock-icon-only": { set: setDockIconOnly, defaultValue: false },
		"bloom-dock-icon-style": {
			set: (v) => setDockIconStyle(parseIconStyle(String(v))),
			defaultValue: "system"
		},
		"bloom-dock-active-style": {
			set: (v) => setDockActiveStyle(parseActiveStyle(String(v))),
			defaultValue: "line"
		},
		"bloom-dock-icon-tone": {
			set: (v) => setDockIconTone(parseIconTone(String(v))),
			defaultValue: "color"
		},
		"bloom-dock-badges": {
			set: (v) => setDockBadges(parseBadges(String(v))),
			defaultValue: false
		},
		"bloom-dock-separator-enabled": { set: setDockSeparatorEnabled, defaultValue: true },
		"bloom-start-icon": { set: setStartIcon, defaultValue: "default" },
		"bloom-dock-preview-enabled": { set: setDockPreviewEnabled, defaultValue: true },
		"bloom-dock-show-background-apps": { set: setDockShowBackgroundApps, defaultValue: true },
		[NOTCH_MONITORS_KEY]: {
			set: (v) => setNotchMonitors(asMonitorSelectionMode(v)),
			defaultValue: "primary"
		},
		[NOTCH_MONITOR_IDS_KEY]: {
			set: (v) => setNotchMonitorIds(parseMonitorIds(v)),
			defaultValue: "[]"
		},
		[NOTCH_MONITOR_MODES_KEY]: {
			set: (v) => setNotchMonitorModes(parseMonitorModes(v)),
			defaultValue: "{}"
		},
		[DOCK_MONITORS_KEY]: {
			set: (v) => setDockMonitors(asMonitorSelectionMode(v)),
			defaultValue: "primary"
		},
		[DOCK_MONITOR_IDS_KEY]: {
			set: (v) => setDockMonitorIds(parseMonitorIds(v)),
			defaultValue: "[]"
		},
		[DOCK_MONITOR_MODES_KEY]: {
			set: (v) => setDockMonitorModes(parseMonitorModes(v)),
			defaultValue: "{}"
		},
		[DOCK_PER_MONITOR_APPS_KEY]: { set: setDockPerMonitorApps, defaultValue: true },
		[NOTCH_MEDIA_ALL_DISPLAYS_KEY]: {
			set: setNotchMediaAllDisplays,
			defaultValue: true
		},
		"bloom-dock-show-hidden-icons": { set: setDockShowHiddenIcons, defaultValue: false },
		"bloom-dock-adaptive": { set: setDockAdaptive, defaultValue: false },
		"bloom-dock-win-number-enabled": { set: setDockWinNumberEnabled, defaultValue: true },
		"bloom-dock-extras-position": { set: setDockExtrasPosition, defaultValue: "off" },
		"bloom-dock-extras-drives": { set: setDockExtrasDrives, defaultValue: true },
		"bloom-dock-extras-recycle-bin": { set: setDockExtrasRecycleBin, defaultValue: true },
		"bloom-dock-task-view": { set: setDockTaskView, defaultValue: false },
		"bloom-dock-folder-stack": { set: setDockFolderStack, defaultValue: false },
		"bloom-dock-extras-hidden-drives": { set: setDockExtrasHiddenDrives, defaultValue: "" },
		"bloom-dock-extras-folders": {
			set: setDockExtrasFolders,
			defaultValue: DEFAULT_ENABLED_FOLDERS
		},
		"bloom-dock-extras-custom-folders": { set: setDockExtrasCustomFolders, defaultValue: "[]" },
		"bloom-dock-groups": { set: setDockGroups, defaultValue: "[]" },
		"bloom-profiles-enabled": setProfilesEnabled,
		"bloom-profiles": (v: unknown) => setProfiles(String(v || "[]")),
		"bloom-profile-active": {
			set: (v: unknown) => setProfileActive(String(v ?? "")),
			defaultValue: ""
		},
		"bloom-weather-enabled": { set: setWeatherEnabled, defaultValue: true },
		"bloom-search-enabled": { set: setSearchEnabled, defaultValue: false },
		"bloom-search-hotkey": {
			set: (v: unknown) => setSearchHotkey(isHotkey(String(v)) ? String(v) : SEARCH_HOTKEYS[0]),
			defaultValue: SEARCH_HOTKEYS[0]
		},
		"bloom-search-url": { set: (v: unknown) => setSearchUrl(String(v)), defaultValue: "" },
		"bloom-search-engine": {
			set: (v: unknown) => setSearchEngine(pick(String(v), SEARCH_ENGINES, SEARCH_ENGINES[0])),
			defaultValue: SEARCH_ENGINES[0]
		},
		"bloom-search-files": { set: setSearchFiles, defaultValue: true },
		"bloom-reminders-enabled": { set: setRemindersEnabled, defaultValue: false },
		"bloom-day-greeting": { set: setDayGreeting, defaultValue: false },
		"bloom-lyrics-enabled": { set: setLyricsEnabled, defaultValue: false },
		"bloom-notch-weather-enabled": { set: setNotchWeatherEnabled, defaultValue: false },
		"bloom-privacy-indicator": { set: setPrivacyIndicator, defaultValue: false },
		"bloom-notch-status-always": { set: setStatusAlways, defaultValue: false },
		"bloom-captures-enabled": { set: setCapturesEnabled, defaultValue: false },
		"bloom-control-buttons": {
			set: (v: unknown) => setControlButtons(cleanControlButtons(String(v ?? ""))),
			defaultValue: DEFAULT_CONTROL_BUTTONS
		},
		"bloom-dock-lens": { set: setDockLens, defaultValue: false },
		"bloom-whats-new-seen": {
			set: (v: unknown) => setWhatsNewSeen(String(v ?? "")),
			defaultValue: ""
		},
		"bloom-calendar-enabled": { set: setCalendarEnabled, defaultValue: true },
		"bloom-calendar-monday-first": { set: setCalendarMondayFirst, defaultValue: false },
		"bloom-notch-command-center-enabled": { set: setControlsPanelEnabled, defaultValue: true },
		"bloom-notch-devices-enabled": { set: setDevicesPanelEnabled, defaultValue: false },
		"bloom-notch-system-enabled": { set: setSystemPanelEnabled, defaultValue: false },
		"bloom-notch-notes-enabled": { set: setNotesPanelEnabled, defaultValue: false },
		"bloom-notch-clipboard-enabled": setClipboardPanelEnabled,
		"bloom-clipboard-persist": setClipboardPersist,
		"bloom-timer-sound-enabled": { set: setTimerSoundEnabled, defaultValue: true },
		"bloom-notch-timer-enabled": { set: setNotchTimerEnabled, defaultValue: false },
		"bloom-music-mode-enabled": { set: setMusicModeEnabled, defaultValue: true },
		"bloom-notch-remember-panel": { set: setNotchRememberPanel, defaultValue: true },
		"bloom-notch-default-panel": {
			set: (v: unknown) => setNotchDefaultPanel(asPanelChoice(v)),
			defaultValue: "calendar"
		},
		"bloom-music-compact-notch": { set: setMusicCompactNotch, defaultValue: true },
		"bloom-media-ambience-enabled": { set: setMediaAmbienceEnabled, defaultValue: true },
		"bloom-notch-glow": {
			set: (v) => setNotchGlow(parseGlow(String(v))),
			defaultValue: "album"
		},
		"bloom-notch-glow-reactive": { set: setNotchGlowReactive, defaultValue: false },
		"bloom-notch-glow-always": { set: setNotchGlowAlways, defaultValue: false },
		"bloom-notch-transfers-enabled": { set: setNotchTransfersEnabled, defaultValue: false },
		"bloom-media-compact-glow-enabled": { set: setMediaCompactGlowEnabled, defaultValue: true },
		"bloom-media-visualizer-enabled": { set: setMediaVisualizerEnabled, defaultValue: true },
		"bloom-visualizer-enabled": { set: setMediaVisualizerEnabled, defaultValue: true },
		"bloom-media-layout": { set: setMediaLayout, defaultValue: "classic" },
		"bloom-corners-enabled": { set: setCornersEnabled, defaultValue: false },
		"bloom-edge-shine-enabled": { set: setEdgeShineEnabled, defaultValue: true },
		"bloom-show-update-indicator": { set: setShowUpdateIndicator, defaultValue: true },
		"bloom-time-format-24h": { set: setTimeFormat24h, defaultValue: false },
		"bloom-low-battery-threshold": {
			set: unlessMoving("bloom-low-battery-threshold", setLowBatteryThreshold),
			defaultValue: 20
		},
		"bloom-scale": { set: setScale, defaultValue: 1 },
		"bloom-temp-unit": {
			set: (v) => setTempUnitFahrenheit(v === "fahrenheit"),
			defaultValue: "celsius"
		},
		"bloom-auto-update": setAutoUpdate,
		"bloom-volume-overlay-enabled": { set: setVolumeOverlayEnabled, defaultValue: true },
		"bloom-volume-edge-enabled": { set: setVolumeEdgeEnabled, defaultValue: true },
		"bloom-brightness-overlay-enabled": { set: setBrightnessOverlayEnabled, defaultValue: true },
		"bloom-brightness-edge-enabled": { set: setBrightnessEdgeEnabled, defaultValue: true },
		[VOLUME_POSITION_KEY]: {
			set: (v) => setVolumeOverlayPosition(asHudSide(v, DEFAULT_VOLUME_SIDE)),
			defaultValue: DEFAULT_VOLUME_SIDE
		},
		[BRIGHTNESS_POSITION_KEY]: {
			set: (v) => setBrightnessOverlayPosition(asHudSide(v, DEFAULT_BRIGHTNESS_SIDE)),
			defaultValue: DEFAULT_BRIGHTNESS_SIDE
		},
		"bloom-theme-mode": { set: setThemeMode, defaultValue: "dark" },
		"bloom-theme-color": {
			set: unlessMoving("bloom-theme-color", setThemeColor),
			defaultValue: "#007aff"
		},
		"bloom-theme-opacity": {
			set: unlessMoving("bloom-theme-opacity", setThemeOpacity),
			defaultValue: 0.8
		},
		"bloom-theme-blur": {
			set: (v) => setThemeBlur(parseBlur(String(v))),
			defaultValue: 20
		},
		"bloom-theme-animated": {
			set: (v) => setThemeAnimated(parseAnimated(String(v))),
			defaultValue: "off"
		},
		"bloom-theme-saturation": {
			set: unlessMoving("bloom-theme-saturation", setThemeSaturation),
			defaultValue: 0.5
		},
		"bloom-theme-brightness": {
			set: unlessMoving("bloom-theme-brightness", setThemeBrightness),
			defaultValue: 0.15
		},
		"bloom-status-widgets": {
			set: (v) => {
				try {
					const parsed = JSON.parse(String(v));
					if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
						setStatusWidgets(parsed);
					}
				} catch {}
			},
			defaultValue: JSON.stringify({ left: ["weather"], right: ["battery"] })
		},
		"bloom-weather-city": {
			set: (v) => {
				citySearchArmedRef.current = false;
				setCityName(v ? String(v) : "");
			},
			defaultValue: ""
		},
		"bloom-language": {
			set: (v) => {
				const next = normalizeLanguageSetting(v);
				setLanguage(next);
				setLocale(resolveLanguage(next));
			},
			defaultValue: "system"
		}
	});

	// ── Listen for system accent changes (adaptive theme) ──
	useEffect(() => {
		const unlisten = listen<string>("system-accent-changed", (event) => {
			const mode = localStorage.getItem("bloom-theme-mode") || "dark";
			if (mode === "adaptive") {
				try {
					const hsl = hexToHsl(event.payload);
					setThemeSaturation(hsl.s / 100);
					setThemeBrightness(hsl.l / 100);
				} catch (e) {
					console.error("Failed to parse system accent color change HSL:", e);
				}
			}
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// ── City search debounce ──
	useEffect(() => {
		if (!citySearchArmedRef.current) return;
		if (cityName.trim().length < 2) {
			setCitySearchResults([]);
			setShowCityDropdown(false);
			setCitySearch("idle");
			return;
		}

		let cancelled = false;
		setCitySearch("searching");
		const timeout = setTimeout(async () => {
			try {
				const res = await fetch(
					`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityName)}&count=5&language=${getLocale()}&format=json`
				);
				if (!res.ok) throw new Error(`HTTP ${res.status}`);
				const data = await res.json();
				if (cancelled) return;
				setCitySearch(data.results?.length ? "found" : "empty");
				if (data.results && data.results.length > 0) {
					setCitySearchResults(
						data.results.map((r: any) => ({
							name: r.name,
							country: r.country || "",
							latitude: r.latitude,
							longitude: r.longitude
						}))
					);
					setShowCityDropdown(true);
				} else {
					setCitySearchResults([]);
				}
			} catch {
				if (cancelled) return;
				setCitySearchResults([]);
				setCitySearch("offline");
			}
		}, 300);

		return () => {
			cancelled = true;
			clearTimeout(timeout);
		};
	}, [cityName, cityRetry]);

	// What was typed without internet is looked for when it comes back.
	useEffect(() => {
		if (citySearch !== "offline") return;
		const retry = () => setCityRetry((n) => n + 1);
		window.addEventListener("online", retry);
		return () => window.removeEventListener("online", retry);
	}, [citySearch]);

	// ── Update checker ──
	const checkForUpdates = async (manual = true) => {
		setUpdateStatus("checking");
		try {
			const result = await invoke<UpdateCheckResult>("check_for_updates", { force: manual });
			if (result.available) {
				setUpdateStatus("available");
				setUpdateVersion(result.version ?? "");
			} else {
				setUpdateStatus("uptodate");
			}
		} catch (e) {
			console.error("Updater error:", e);
			setUpdateStatus("error");
		}
	};

	const installUpdate = async () => {
		try {
			setUpdateStatus("downloading");
			await invoke("install_update");
			setUpdateStatus("idle");
		} catch (e) {
			console.error(e);
			setUpdateStatus("error");
		}
	};

	// Reflect install progress triggered from any window (including auto-update).
	useEffect(() => {
		const unlisten = listen<{ status: string; progress?: number }>(
			"auto-update-status",
			(event) => {
				switch (event.payload.status) {
					case "downloading":
						setUpdateStatus("downloading");
						break;
					case "installing":
						setUpdateStatus("installing");
						break;
					case "done":
						setUpdateStatus((prev) =>
							prev === "downloading" || prev === "installing" ? "idle" : prev
						);
						break;
				}
			}
		);
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	const setExtra = (key: ExtraKey, value: string) => {
		keepExtra(key, value);
		return saveSetting(key, value);
	};
	const toggleExtra = (key: ExtraKey) => void setExtra(key, String(extras[key] !== "true"));

	/** Rejects, with the switch back as it was, when Windows does not allow it. */
	const toggleHideFromCapture = async () => {
		const enabled = extras["bloom-hide-from-capture"] !== "true";
		if (!(await setExtra("bloom-hide-from-capture", String(enabled)))) return;
		try {
			await invoke("set_hide_from_capture", { enabled });
		} catch (error) {
			await setExtra("bloom-hide-from-capture", String(!enabled));
			throw error;
		}
	};

	/** Whether the notices of other programs are read. False when Windows did not allow it:
	 * then it stays off, so that the switch never says something that is not happening. */
	const readNotifications = async (enabled: boolean): Promise<boolean> => {
		const on = await invoke<boolean>("set_app_notifications_enabled", { enabled }).catch(
			(error) => {
				console.error("Could not read the notifications:", error);
				return false;
			}
		);
		return (on === true) === enabled;
	};
	const toggleAppNotifications = async (): Promise<boolean> => {
		const enabled = settingNow(NOTIFICATIONS_KEY) !== "true";
		const done = await readNotifications(enabled);
		await saveSetting(NOTIFICATIONS_KEY, String(enabled && done));
		return done;
	};

	/** Several settings at once, whichever they are, with what each needs besides being saved. */
	const applyValues = async (values: Record<string, string>, undoable = true) => {
		saveSoonNow.current();
		const { "bloom-theme-mode": mode, ...rest } = values;
		// Last: the theme is painted when the mode arrives.
		const entries = mode === undefined ? rest : { ...rest, "bloom-theme-mode": mode };
		if (!Object.keys(entries).length) return;
		if (!(await enqueueSave(entries, () => saveSettings(entries), undoable))) return;
		await loadAllSettings(null);
		if ("bloom-search-enabled" in entries || "bloom-search-hotkey" in entries) {
			await applySearchHotkey();
		}
		if ("bloom-hide-from-capture" in entries) {
			const enabled = entries["bloom-hide-from-capture"] === "true";
			await invoke("set_hide_from_capture", { enabled }).catch(console.error);
		}
		if (NOTIFICATIONS_KEY in entries) {
			const enabled = entries[NOTIFICATIONS_KEY] === "true";
			if (!(await readNotifications(enabled)) && enabled)
				await saveSetting(NOTIFICATIONS_KEY, "false");
		}
	};

	/** Takes back the last change made here. */
	const undoLast = async () => {
		await flushPendingSaves();
		const before = undoStack.current.pop();
		if (!before) return;
		await applyValues(
			Object.fromEntries(
				Object.entries(before).map(([key, value]) => [key, value ?? defaultOf(key) ?? ""])
			),
			false
		);
	};
	// Each profile has its own values: what was changed in another one is not taken back here.
	useEffect(() => {
		undoStack.current.clear();
		setCanUndo(false);
	}, [profileActive]);

	// The rows that read their setting from the store save it here, as the rest.
	const writeSettings = useRef(async (_entries: Record<string, string>, _moving: boolean) => true);
	writeSettings.current = async (entries, moving) => {
		if (moving) {
			saveSoon(entries);
			return true;
		}
		saveSoonNow.current();
		return enqueueSave(entries, () => saveSettings(entries));
	};
	useEffect(
		() => connectSettingWriter((entries, moving) => writeSettings.current(entries, moving)),
		[]
	);

	const isOn = (key: string) => (settingNow(key) ?? defaultOf(key)) === "true";
	const reset = (keys: readonly string[]) => {
		const values = changedFrom(keys, settingNow);
		const onNow = PANEL_KEYS.filter(isOn);
		// The Island always keeps a panel.
		if (onNow.length && onNow.every((key) => values[key] === "false")) {
			for (const key of onNow) delete values[key];
			if (!Object.keys(values).length) return;
		}
		void applyValues(values);
	};
	const resetRow = (id: string) => reset(ROW_SETTINGS[id] ?? []);
	const resetTab = (tab: string) => reset(settingsOfTab(tab));

	/** The switch of a row that is only on or off, for the results of the search. */
	const rowSwitch = (id: string): RowSwitch | null => {
		if (id === "general:launch-at-login") {
			return { on: autostart, toggle: () => void toggleAutostart() };
		}
		const key = switchOf(id);
		if (!key) return null;
		const on = isOn(key);
		if (on && PANEL_KEYS.includes(key) && PANEL_KEYS.filter(isOn).length <= 1) return null;
		// Off with the calendar, whatever is saved: its own row says so.
		if (id === "tools:reminders" && !isOn("bloom-calendar-enabled")) return null;
		const own: Record<string, () => unknown> = {
			"tools:search-enabled": toggleSearch,
			"notch:ambient-glow": toggleAmbience,
			"notch:app-notifications": toggleAppNotifications
		};
		if (id === "notch:ambient-glow")
			return { on: on && settingNow("bloom-notch-glow") !== "off", toggle: own[id] };
		return { on, toggle: own[id] ?? (() => applyValues({ [key]: String(!on) })) };
	};

	const setAdvancedMode = (on: boolean) => {
		setAdvanced(on);
		void saveSetting("bloom-settings-advanced", String(on));
	};

	backupHooks.flush = flushPendingSaves;
	backupHooks.reload = async () => {
		// As after an import: from the file, as its events may still be on their way.
		await loadAllSettings(null);
		await applySearchHotkey();
	};

	// ── Autostart ──
	const toggleAutostart = async () => {
		try {
			const currentlyEnabled = await isEnabled();
			if (currentlyEnabled) {
				await disable();
				setAutostart(false);
			} else {
				await enable();
				setAutostart(true);
			}
		} catch (err) {}
	};

	// ── Simple boolean toggles ──

	// ── Bloom Plus toggles ──
	const flipSetting = (value: boolean, setter: (next: boolean) => void, key: string) => {
		const next = !value;
		setter(next);
		void saveSetting(key, String(next));
	};

	// The motor registers the shortcut from the saved settings; "in-use" means another program has it.
	const applySearchHotkey = async () => {
		try {
			await invoke("apply_search_hotkey");
			setSearchHotkeyNotice(null);
		} catch (error) {
			setSearchHotkeyNotice(String(error).includes("in-use") ? "in-use" : "invalid");
		}
	};
	// Tried again when Settings opens, so a shortcut that isn't working says so.
	useEffect(() => {
		if (isLoaded && searchEnabled) void applySearchHotkey();
	}, [isLoaded]);

	const toggleSearch = async () => {
		const next = !searchEnabled;
		setSearchEnabled(next);
		if (!(await saveSetting("bloom-search-enabled", String(next)))) return;
		// Just turned on, it has to open: another shortcut takes over from one in use.
		const hotkey = await claimSearchHotkey(searchHotkey).catch(() => null);
		if (!hotkey) return applySearchHotkey();
		setSearchHotkey(hotkey);
		setSearchHotkeyNotice(hotkey === searchHotkey ? null : "replaced");
	};

	const changeSearchHotkey = async (value: string) => {
		setSearchHotkey(value);
		if (await saveSetting("bloom-search-hotkey", value)) await applySearchHotkey();
	};

	const changeSearchEngine = (value: string) => {
		setSearchEngine(value);
		void saveSetting("bloom-search-engine", value);
	};

	const changeSearchUrl = (value: string) => {
		setSearchUrl(value);
		void saveSetting("bloom-search-url", value);
	};

	const toggleSearchFiles = () => flipSetting(searchFiles, setSearchFiles, "bloom-search-files");
	const toggleReminders = () =>
		flipSetting(remindersEnabled, setRemindersEnabled, "bloom-reminders-enabled");
	const toggleDayGreeting = () => flipSetting(dayGreeting, setDayGreeting, "bloom-day-greeting");
	const toggleLyrics = () => flipSetting(lyricsEnabled, setLyricsEnabled, "bloom-lyrics-enabled");
	const toggleNotchWeather = () => {
		if (notchWeatherEnabled && enabledPanelCount <= 1) return;
		flipSetting(notchWeatherEnabled, setNotchWeatherEnabled, "bloom-notch-weather-enabled");
	};
	const toggleStatusAlways = () =>
		flipSetting(statusAlways, setStatusAlways, "bloom-notch-status-always");
	const togglePrivacyIndicator = () =>
		flipSetting(privacyIndicator, setPrivacyIndicator, "bloom-privacy-indicator");
	const toggleCaptures = () =>
		flipSetting(capturesEnabled, setCapturesEnabled, "bloom-captures-enabled");
	const toggleDockLens = () => flipSetting(dockLens, setDockLens, "bloom-dock-lens");

	const changeControlButtons = (ids: string[]) => {
		const value = cleanControlButtons(ids.join(","));
		setControlButtons(value);
		void saveSetting("bloom-control-buttons", value);
	};

	const markWhatsNewSeen = (version: string) => {
		setWhatsNewSeen(version);
		void saveSetting("bloom-whats-new-seen", version);
	};

	// The notch needs at least one panel, so the last one on can't be turned off.
	const enabledPanelCount =
		Number(calendarEnabled) +
		Number(controlsPanelEnabled) +
		Number(devicesPanelEnabled) +
		Number(notesPanelEnabled) +
		Number(clipboardPanelEnabled) +
		Number(systemPanelEnabled) +
		Number(notchWeatherEnabled);

	const toggleCalendarMondayFirst = () => {
		const next = !calendarMondayFirst;
		setCalendarMondayFirst(next);
		saveSetting("bloom-calendar-monday-first", String(next));
	};

	const toggleCalendar = () => {
		const next = !calendarEnabled;
		if (!next && enabledPanelCount <= 1) return;
		setCalendarEnabled(next);
		saveSetting("bloom-calendar-enabled", String(next));
	};

	const toggleControlsPanel = () => {
		const next = !controlsPanelEnabled;
		if (!next && enabledPanelCount <= 1) return;
		setControlsPanelEnabled(next);
		saveSetting("bloom-notch-command-center-enabled", String(next));
	};

	const toggleDevicesPanel = () => {
		const next = !devicesPanelEnabled;
		if (!next && enabledPanelCount <= 1) return;
		setDevicesPanelEnabled(next);
		saveSetting("bloom-notch-devices-enabled", String(next));
	};

	const toggleNotesPanel = () => {
		const next = !notesPanelEnabled;
		if (!next && enabledPanelCount <= 1) return;
		setNotesPanelEnabled(next);
		saveSetting("bloom-notch-notes-enabled", String(next));
	};

	const toggleClipboardPanel = () => {
		const next = !clipboardPanelEnabled;
		if (!next && enabledPanelCount <= 1) return;
		setClipboardPanelEnabled(next);
		saveSetting("bloom-notch-clipboard-enabled", String(next));
	};

	const toggleClipboardPersist = () => {
		const next = !clipboardPersist;
		setClipboardPersist(next);
		saveSetting("bloom-clipboard-persist", String(next));
	};

	const toggleSystemPanel = () => {
		const next = !systemPanelEnabled;
		if (!next && enabledPanelCount <= 1) return;
		setSystemPanelEnabled(next);
		saveSetting("bloom-notch-system-enabled", String(next));
	};

	const toggleNotchTimer = () => {
		const next = !notchTimerEnabled;
		setNotchTimerEnabled(next);
		saveSetting("bloom-notch-timer-enabled", String(next));
	};

	const toggleTimerSound = () => {
		const next = !timerSoundEnabled;
		setTimerSoundEnabled(next);
		saveSetting("bloom-timer-sound-enabled", String(next));
	};

	const toggleMusicMode = () => {
		const next = !musicModeEnabled;
		setMusicModeEnabled(next);
		saveSetting("bloom-music-mode-enabled", String(next));
	};

	/** What a click on the Island opens: always the same panel, or the last one used. */
	const changeNotchOpening = (choice: NotchPanelChoice | "last") => {
		setNotchRememberPanel(choice === "last");
		saveSetting("bloom-notch-remember-panel", String(choice === "last"));
		if (choice === "last") return;
		setNotchDefaultPanel(choice);
		saveSetting("bloom-notch-default-panel", choice);
	};

	const toggleMusicCompactNotch = () => {
		const next = !musicCompactNotch;
		setMusicCompactNotch(next);
		saveSetting("bloom-music-compact-notch", String(next));
	};

	const toggleShelfPersist = () => {
		const next = !shelfPersist;
		setShelfPersist(next);
		saveSetting("bloom-shelf-persist", String(next));
	};

	const toggleMediaLayout = (layout: "classic" | "compact") => {
		setMediaLayout(layout);
		saveSetting("bloom-media-layout", layout);
	};

	const toggleVolumeOverlay = () => {
		const next = !volumeOverlayEnabled;
		setVolumeOverlayEnabled(next);
		saveSetting("bloom-volume-overlay-enabled", String(next));
	};

	const toggleVolumeEdge = () => {
		const next = !volumeEdgeEnabled;
		setVolumeEdgeEnabled(next);
		saveSetting("bloom-volume-edge-enabled", String(next));
	};

	const toggleBrightnessOverlay = () => {
		const next = !brightnessOverlayEnabled;
		setBrightnessOverlayEnabled(next);
		saveSetting("bloom-brightness-overlay-enabled", String(next));
	};

	const toggleBrightnessEdge = () => {
		const next = !brightnessEdgeEnabled;
		setBrightnessEdgeEnabled(next);
		saveSetting("bloom-brightness-edge-enabled", String(next));
	};

	const handleVolumeOverlayPositionChange = (position: HudSide) => {
		setVolumeOverlayPosition(position);
		saveSetting(VOLUME_POSITION_KEY, position);
	};

	const handleBrightnessOverlayPositionChange = (position: HudSide) => {
		setBrightnessOverlayPosition(position);
		saveSetting(BRIGHTNESS_POSITION_KEY, position);
	};

	// One switch for the Island's light: "off" as its color hides it just the same.
	const glowEnabled = mediaAmbienceEnabled && notchGlow !== "off";
	const toggleAmbience = () => {
		const next = !glowEnabled;
		setMediaAmbienceEnabled(next);
		saveSetting("bloom-media-ambience-enabled", String(next));
		if (next && notchGlow === "off") changeNotchGlow("album");
	};

	const changeNotchGlow = (value: string) => {
		const next = parseGlow(value);
		setNotchGlow(next);
		saveSetting("bloom-notch-glow", next);
	};

	const toggleNotchGlowReactive = () => {
		const next = !notchGlowReactive;
		setNotchGlowReactive(next);
		saveSetting("bloom-notch-glow-reactive", String(next));
	};

	const toggleNotchTransfers = () => {
		const next = !notchTransfersEnabled;
		setNotchTransfersEnabled(next);
		saveSetting("bloom-notch-transfers-enabled", String(next));
	};

	const toggleNotchGlowAlways = () => {
		const next = !notchGlowAlways;
		setNotchGlowAlways(next);
		saveSetting("bloom-notch-glow-always", String(next));
	};

	const toggleCompactGlow = () => {
		const next = !mediaCompactGlowEnabled;
		setMediaCompactGlowEnabled(next);
		saveSetting("bloom-media-compact-glow-enabled", String(next));
	};

	const toggleVisualizer = () => {
		const next = !mediaVisualizerEnabled;
		setMediaVisualizerEnabled(next);
		saveSetting("bloom-media-visualizer-enabled", String(next));
	};

	const toggleEdgeShine = () => {
		const next = !edgeShineEnabled;
		setEdgeShineEnabled(next);
		saveSetting("bloom-edge-shine-enabled", String(next));
	};
	const toggleCorners = () => {
		const next = !cornersEnabled;
		setCornersEnabled(next);
		saveSetting("bloom-corners-enabled", String(next));
	};

	const toggleUpdateIndicator = () => {
		const next = !showUpdateIndicator;
		setShowUpdateIndicator(next);
		saveSetting("bloom-show-update-indicator", String(next));
	};

	const toggleTimeFormat24h = () => {
		const next = !timeFormat24h;
		setTimeFormat24h(next);
		saveSetting("bloom-time-format-24h", String(next));
	};

	const toggleTempUnit = () => {
		const next = !tempUnitFahrenheit;
		setTempUnitFahrenheit(next);
		saveSetting("bloom-temp-unit", next ? "fahrenheit" : "celsius");
	};

	const toggleDock = () => {
		const next = !dockEnabled;
		setDockEnabled(next);
		saveSetting("bloom-dock-enabled", String(next));
	};

	const toggleDockPreview = () => {
		const next = !dockPreviewEnabled;
		setDockPreviewEnabled(next);
		saveSetting("bloom-dock-preview-enabled", String(next));
	};

	const toggleDockShowHiddenIcons = () => {
		const next = !dockShowHiddenIcons;
		setDockShowHiddenIcons(next);
		saveSetting("bloom-dock-show-hidden-icons", String(next));
	};

	const toggleDockShowBackgroundApps = () => {
		const next = !dockShowBackgroundApps;
		setDockShowBackgroundApps(next);
		saveSetting("bloom-dock-show-background-apps", String(next));
	};

	const setNotchMonitorsValue = (mode: MonitorSelectionMode) => {
		setNotchMonitors(mode);
		saveSetting(NOTCH_MONITORS_KEY, mode);
	};

	const toggleNotchMonitorId = (id: string) => {
		const next = notchMonitorIds.some((existing) => sameMonitorId(existing, id))
			? notchMonitorIds.filter((existing) => !sameMonitorId(existing, id))
			: [...notchMonitorIds, id];
		setNotchMonitorIds(next);
		saveSetting(NOTCH_MONITOR_IDS_KEY, serializeMonitorIds(next));
	};

	const setDockMonitorsValue = (mode: MonitorSelectionMode) => {
		setDockMonitors(mode);
		saveSetting(DOCK_MONITORS_KEY, mode);
	};

	const toggleDockMonitorId = (id: string) => {
		const next = dockMonitorIds.some((existing) => sameMonitorId(existing, id))
			? dockMonitorIds.filter((existing) => !sameMonitorId(existing, id))
			: [...dockMonitorIds, id];
		setDockMonitorIds(next);
		saveSetting(DOCK_MONITOR_IDS_KEY, serializeMonitorIds(next));
	};

	const setNotchMonitorMode = (monitorId: string, mode: BehaviorMode | null) => {
		const next = setMonitorModeOverride(notchMonitorModes, monitorId, mode);
		setNotchMonitorModes(next);
		saveSetting(NOTCH_MONITOR_MODES_KEY, serializeMonitorModes(next));
	};

	const setDockMonitorMode = (monitorId: string, mode: BehaviorMode | null) => {
		const next = setMonitorModeOverride(dockMonitorModes, monitorId, mode);
		setDockMonitorModes(next);
		saveSetting(DOCK_MONITOR_MODES_KEY, serializeMonitorModes(next));
	};

	const toggleDockPerMonitorApps = () => {
		const next = !dockPerMonitorApps;
		setDockPerMonitorApps(next);
		saveSetting(DOCK_PER_MONITOR_APPS_KEY, String(next));
	};

	const toggleNotchMediaAllDisplays = () => {
		const next = !notchMediaAllDisplays;
		setNotchMediaAllDisplays(next);
		saveSetting(NOTCH_MEDIA_ALL_DISPLAYS_KEY, String(next));
	};

	const toggleDockIconOnly = () => {
		const next = !dockIconOnly;
		setDockIconOnly(next);
		saveSetting("bloom-dock-icon-only", String(next));
	};

	const handleDockIconStyleChange = (style: string) => {
		const next = parseIconStyle(style);
		setDockIconStyle(next);
		saveSetting("bloom-dock-icon-style", next);
	};

	const handleDockActiveStyleChange = (style: string) => {
		const next = parseActiveStyle(style);
		setDockActiveStyle(next);
		saveSetting("bloom-dock-active-style", next);
	};

	const toggleDockBadges = () => {
		const next = !dockBadges;
		setDockBadges(next);
		saveSetting("bloom-dock-badges", String(next));
	};

	const toggleDockSeparator = () => {
		const next = !dockSeparatorEnabled;
		setDockSeparatorEnabled(next);
		saveSetting("bloom-dock-separator-enabled", String(next));
	};

	const handleStartIconChange = (icon: string) => {
		setStartIcon(icon);
		saveSetting("bloom-start-icon", icon);
	};

	const toggleDockAdaptive = () => {
		const next = !dockAdaptive;
		setDockAdaptive(next);
		saveSetting("bloom-dock-adaptive", String(next));
	};

	const toggleDockWinNumber = () => {
		const next = !dockWinNumberEnabled;
		setDockWinNumberEnabled(next);
		saveSetting("bloom-dock-win-number-enabled", String(next));
	};

	const handleDockExtrasPositionChange = (position: string) => {
		setDockExtrasPosition(position);
		saveSetting("bloom-dock-extras-position", position);
	};

	const toggleDockExtrasDrives = () => {
		const next = !dockExtrasDrives;
		setDockExtrasDrives(next);
		saveSetting("bloom-dock-extras-drives", String(next));
	};

	const toggleDockExtrasDrive = (letter: string) => {
		const next = toggleHiddenDrive(dockExtrasHiddenDrives, letter);
		setDockExtrasHiddenDrives(next);
		saveSetting("bloom-dock-extras-hidden-drives", next);
	};

	const toggleDockExtrasRecycleBin = () => {
		const next = !dockExtrasRecycleBin;
		setDockExtrasRecycleBin(next);
		saveSetting("bloom-dock-extras-recycle-bin", String(next));
	};

	const toggleDockTaskView = () => {
		const next = !dockTaskView;
		setDockTaskView(next);
		saveSetting("bloom-dock-task-view", String(next));
	};

	const toggleDockFolderStack = () => {
		const next = !dockFolderStack;
		setDockFolderStack(next);
		saveSetting("bloom-dock-folder-stack", String(next));
	};

	const toggleDockExtraFolder = (id: string) => {
		const next = toggleEnabledFolder(dockExtrasFolders, id);
		setDockExtrasFolders(next);
		saveSetting("bloom-dock-extras-folders", next);
	};

	const handleAddDockExtraFolder = async () => {
		try {
			const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
			const selected = await openDialog({
				title: t("ui.useSettings.addAFolderToTheDock"),
				directory: true,
				multiple: false
			});
			if (typeof selected === "string") {
				const next = addCustomFolder(dockExtrasCustomFolders, selected);
				setDockExtrasCustomFolders(next);
				saveSetting("bloom-dock-extras-custom-folders", next);
			}
		} catch (e) {
			console.error("Folder picker failed:", e);
		}
	};

	const handleRemoveDockExtraFolder = (path: string) => {
		const next = removeCustomFolder(dockExtrasCustomFolders, path);
		setDockExtrasCustomFolders(next);
		saveSetting("bloom-dock-extras-custom-folders", next);
	};

	const handleCreateDockGroup = (name: string, apps: string[]) => {
		const id = `group-${Date.now().toString(36)}`;
		const next = addGroupRaw(dockGroups, { id, name, apps, folder: true });
		setDockGroups(next);
		saveSetting("bloom-dock-groups", next);
	};

	/** Dragged icons that leave a group are pinned again. */
	const returnPins = async (freed: AppInfo[]) => {
		if (!freed.length) return;
		const pins = await invoke<AppInfo[]>("load_pinned_apps", { raw: true });
		await invoke("save_pinned_apps", {
			apps: [...pins, ...freed.filter((app) => !pins.some((pin) => pin.path === app.path))]
		});
	};

	const handleUpdateDockGroup = async (id: string, name: string, apps: string[]) => {
		const old = parseGroups(dockGroups).find((group) => group.id === id);
		if (!old) return;
		const { group, freed } = withGroupApps({ ...old, name }, apps);
		await returnPins(freed);
		const next = updateGroupRaw(dockGroups, group);
		setDockGroups(next);
		saveSetting("bloom-dock-groups", next);
	};

	const handleRemoveDockGroups = async (ids: string[]) => {
		const idSet = new Set(ids);
		const seen = new Set<string>();
		const freed = parseGroups(dockGroups)
			.filter((group) => idSet.has(group.id))
			.flatMap((group) => group.pins ?? [])
			.filter((app) => !seen.has(app.path) && (seen.add(app.path), true));
		await returnPins(freed);
		const next = ids.reduce((raw, id) => removeGroupRaw(raw, id), dockGroups);
		setDockGroups(next);
		saveSetting("bloom-dock-groups", next);
	};

	const toggleProfilesEnabled = () => {
		const next = !profilesEnabled;
		setProfilesEnabled(next);
		saveSetting("bloom-profiles-enabled", String(next));
	};

	const handleSaveCurrentAsProfile = async (name: string) => {
		const profile = await invoke<Profile>("save_profile_from_current", { name });
		const next = addProfileRaw(profilesRef.current, profile);
		setProfiles(next);
		saveSetting("bloom-profiles", next);
	};

	const capture = (name: string) => invoke<Profile>("save_profile_from_current", { name });

	/** The profile as Bloom is now; its name and its rules stay. */
	const handleUpdateProfile = async (id: string) => {
		await flushPendingSaves();
		const { name } = parseProfiles(profilesRef.current).find((profile) => profile.id === id)!;
		const { settings, pinned_apps } = await capture(name);
		const next = serializeProfiles(
			parseProfiles(profilesRef.current).map((profile) =>
				profile.id === id ? { ...profile, settings, pinned_apps } : profile
			)
		);
		setProfiles(next);
		await saveSetting("bloom-profiles", next);
	};

	const startingTrial = useRef(false);
	/** Puts a profile in effect for some seconds: the backend goes back to Normal by itself. */
	const handleTryProfile = async (id: string) => {
		await flushPendingSaves();
		startingTrial.current = true;
		try {
			const list = parseProfiles(profilesRef.current).filter(({ id }) => id !== TRIAL_PROFILE_ID);
			const chosen = list.find((profile) => profile.id === id)!;
			if (!profileActive || profileActive === NORMAL_PROFILE_ID) {
				// What it goes back to: Normal as it is now, as the backend does when leaving it.
				const now = { ...(await capture("Normal")), id: NORMAL_PROFILE_ID };
				const at = list.findIndex((profile) => profile.id === NORMAL_PROFILE_ID);
				list.splice(Math.max(at, 0), at < 0 ? 0 : 1, now);
			}
			const trial = { ...chosen, id: TRIAL_PROFILE_ID, rules: TRIAL_RULES };
			const next = [...list, trial];
			const saved = await invoke<Record<string, unknown>>("load_settings");
			const changes = Object.entries(
				profileChanges(next, trial, (key) => (saved[key] == null ? null : String(saved[key])))
			);
			// The way back is saved before anything changes.
			await saveSettings({ "bloom-profiles": serializeProfiles(next) });
			await saveSettings({
				...Object.fromEntries(changes.filter(([, value]) => value !== null)),
				"bloom-profile-active": TRIAL_PROFILE_ID
			} as Record<string, string>);
			if (trial.pinned_apps) await invoke("save_pinned_apps", { apps: trial.pinned_apps });
			await Promise.all(
				changes
					.filter(([, value]) => value === null)
					.map(([key, value]) => invoke("save_setting", { key, value }))
			);
		} finally {
			startingTrial.current = false;
		}
	};

	/** Without the profile in effect, the backend goes back to Normal in the same write. */
	const handleStopTrial = () => handleRemoveProfiles([TRIAL_PROFILE_ID]);

	// Once the trial is over, nothing of it stays in the list.
	useEffect(() => {
		if (!isLoaded || startingTrial.current || profileActive === TRIAL_PROFILE_ID) return;
		if (parseProfiles(profiles).some(({ id }) => id === TRIAL_PROFILE_ID)) handleStopTrial();
	}, [isLoaded, profileActive, profiles]);

	const handleRemoveProfiles = (ids: string[]) => {
		const next = ids.reduce((raw, id) => removeProfileRaw(raw, id), profiles);
		setProfiles(next);
		saveSetting("bloom-profiles", next);
	};

	const handleProfileRules = (id: string, rules: ProfileRule[]) => {
		const next = setRulesRaw(profiles, id, rules);
		setProfiles(next);
		saveSetting("bloom-profiles", next);
	};

	const toggleAutoUpdate = () => {
		const next = !autoUpdate;
		setAutoUpdate(next);
		saveSetting("bloom-auto-update", String(next));
	};

	const handleLanguageChange = (code: string) => {
		const next = normalizeLanguageSetting(code);
		setLanguage(next);
		setLocale(resolveLanguage(next));
		saveSetting("bloom-language", next);
	};

	// ── Value setters ──
	const setDockModeValue = (newMode: string) => {
		setDockMode(newMode);
		saveSetting("bloom-dock-mode", newMode);
	};

	const setNotchModeValue = (newMode: string) => {
		setNotchMode(newMode);
		saveSetting("bloom-notch-mode", newMode);
	};

	const handleDockEdgeDelayChange = (val: number) => {
		setDockEdgeDelay(val);
		saveSoon({ "bloom-dock-edge-delay": val.toString() });
	};

	const handleNotchEdgeDelayChange = (val: number) => {
		setNotchEdgeDelay(val);
		saveSoon({ "bloom-notch-edge-delay": val.toString() });
	};

	const handleOverlayEdgeDelayChange = (val: number) => {
		setOverlayEdgeDelay(val);
		saveSoon({ "bloom-overlay-edge-delay": val.toString() });
	};

	const handleThresholdChange = (val: number) => {
		setLowBatteryThreshold(val);
		saveSoon({ "bloom-low-battery-threshold": val.toString() });
	};

	const handleScaleChange = (val: number) => {
		setScale(val);
		saveSetting("bloom-scale", val.toString());
	};

	const hasWeather = ({ left, right }: WidgetConfig) => [...left, ...right].includes("weather");
	const handleWidgetsChange = (config: WidgetConfig) => {
		setStatusWidgets(config);
		// Without its widget nothing asks for the temperature.
		const weather = hasWeather(config);
		if (weather !== hasWeather(shownWidgets)) {
			setWeatherEnabled(weather);
			saveSetting("bloom-weather-enabled", String(weather));
		}
		saveSetting("bloom-status-widgets", JSON.stringify(config));
	};

	// ── Theme handlers ──
	const handleThemeModeChange = async (mode: string) => {
		setThemeMode(mode);
		saveSetting("bloom-theme-mode", mode);

		if (mode === "adaptive") {
			try {
				const accentHex = await invoke<string>("get_system_accent_color");
				const hsl = hexToHsl(accentHex);
				setThemeSaturation(hsl.s / 100);
				saveSetting("bloom-theme-saturation", String(hsl.s / 100));
				setThemeBrightness(hsl.l / 100);
				saveSetting("bloom-theme-brightness", String(hsl.l / 100));
			} catch (e) {
				console.error("Failed to parse adaptive accent HSL:", e);
			}
		}
	};

	const handleThemeColorChange = (color: string) => {
		const hsl = hexToHsl(color);
		setThemeColor(color);
		setThemeSaturation(hsl.s / 100);
		setThemeBrightness(hsl.l / 100);
		saveSoon({
			"bloom-theme-color": color,
			"bloom-theme-saturation": String(hsl.s / 100),
			"bloom-theme-brightness": String(hsl.l / 100)
		});
	};

	const handleOpacityChange = (value: number) => {
		setThemeOpacity(value);
		saveSoon({ "bloom-theme-opacity": String(value) });
	};

	const handleBlurChange = (value: number) => {
		setThemeBlur(value);
		saveSoon({ "bloom-theme-blur": String(value) });
	};

	const handleAnimatedChange = (value: string) => {
		const next = parseAnimated(value);
		setThemeAnimated(next);
		saveSetting("bloom-theme-animated", next);
	};

	const handleSaturationChange = (value: number) => {
		setThemeSaturation(value);
		saveSoon({ "bloom-theme-saturation": String(value) });
	};

	const handleBrightnessChange = (value: number) => {
		setThemeBrightness(value);
		saveSoon({ "bloom-theme-brightness": String(value) });
	};

	// ── City search ──
	const selectCity = async (city: {
		name: string;
		country: string;
		latitude: number;
		longitude: number;
	}) => {
		citySearchArmedRef.current = false;
		setCityName(city.name);
		setShowCityDropdown(false);
		setCitySearchResults([]);
		setCitySearch("idle");
		const saved =
			(await saveLocation("bloom-weather-lat", city.latitude.toString())) &&
			(await saveLocation("bloom-weather-lon", city.longitude.toString())) &&
			(await saveSetting("bloom-weather-city", city.name));
		if (saved) emit("weather-refresh", { lat: city.latitude, lon: city.longitude });
	};

	/** Without choosing one: back to the saved city. */
	const cancelCitySearch = () => {
		citySearchArmedRef.current = false;
		setShowCityDropdown(false);
		setCitySearchResults([]);
		setCitySearch("idle");
		setCityName(localStorage.getItem("bloom-weather-city") ?? "");
	};

	/** Leaving the field closes the list, and what was typed stays. */
	const leaveCityField = () => {
		if (cityName.trim()) setShowCityDropdown(false);
		else cancelCitySearch();
	};

	const handleCityClear = async () => {
		citySearchArmedRef.current = false;
		setCityName("");
		setShowCityDropdown(false);
		setCitySearchResults([]);
		setCitySearch("idle");
		const saved =
			(await saveLocation("bloom-weather-lat", null)) &&
			(await saveLocation("bloom-weather-lon", null)) &&
			(await saveSetting("bloom-weather-city", null)) &&
			(await saveSetting("bloom-weather-ip-allowed", "false"));
		if (saved) emit("weather-refresh", true);
	};

	// ── Reset to defaults ──
	const resetToDefaults = async () => {
		try {
			const { ask } = await import("@tauri-apps/plugin-dialog");
			const confirmed = await ask(t("settings.dialogs.resetBody"), {
				title: t("settings.dialogs.resetTitle"),
				kind: "warning",
				okLabel: t("settings.dialogs.resetConfirm"),
				cancelLabel: t("common.cancel")
			});
			if (!confirmed) return;

			await invoke("reset_settings");

			// settings.json is cleared, but every window also caches bloom keys
			// in localStorage; drop them so the restart can't resurrect values.
			// The first-run/version sentinels are lifecycle markers, not
			// preferences — keeping them avoids replaying the splash, which
			// would also re-trigger the first-run autostart enable. What the
			// user made (notes, reminders, groups and flowers) is not a
			// preference either, and stays too. Same list as `is_reset_kept`
			// in commands.rs; the dialog above says it.
			const keep = new Set([
				"bloom-first-run",
				"bloom-app-version",
				"bloom-whats-new-seen",
				"bloom-notes-text",
				"bloom-reminders",
				"bloom-dock-groups",
				"bloom-dock-flowers"
			]);
			for (const key of Object.keys(localStorage)) {
				if (key.startsWith("bloom-") && !keep.has(key)) localStorage.removeItem(key);
			}

			await invoke("restart_bloom").catch(console.error);
		} catch (e) {
			console.error("Reset failed:", e);
		}
	};

	// ── Export / Import ──
	// The backend opens the native dialog and owns the file path, so these
	// cannot be used to read or write arbitrary files from a webview.
	const handleExportSettings = async () => {
		setExportStatus("exporting");
		try {
			const filePath = await invoke<string | null>("export_settings_to_file", {
				title: t("settings.dialogs.exportTitle")
			});
			if (filePath) {
				setExportStatus("success");
				setTimeout(() => setExportStatus("idle"), 2000);
			} else {
				setExportStatus("idle");
			}
		} catch (e) {
			console.error("Export failed:", e);
			setExportStatus("error");
			setTimeout(() => setExportStatus("idle"), 3000);
		}
	};

	const handleImportSettings = async () => {
		setImportStatus("importing");
		try {
			const filePath = await invoke<string | null>("import_settings_from_file", {
				title: t("settings.dialogs.importTitle")
			});
			if (filePath) {
				// From the file: the events of the import may still be on their way.
				await loadAllSettings(null);
				await applySearchHotkey();
				setImportStatus("success");
				setTimeout(() => setImportStatus("idle"), 2000);
			} else {
				setImportStatus("idle");
			}
		} catch (e) {
			console.error("Import failed:", e);
			setImportStatus("error");
			setTimeout(() => setImportStatus("idle"), 3000);
		}
	};

	// The same one while nothing in it changes: what is memoized is not drawn again for nothing.
	return useSteady({
		extras,
		setExtra,
		toggleExtra,
		toggleHideFromCapture,
		toggleAppNotifications,
		agentAlertsEnabled,
		toggleAgentAlerts: () => {
			void saveSetting("bloom-agent-alerts-enabled", String(!agentAlertsEnabled));
		},
		isLoaded,
		flushPendingSaves,
		saveError,
		saveErrorDetail,
		dismissSaveError,
		// System
		autostart,
		toggleAutostart,
		language,
		handleLanguageChange,
		autoUpdate,
		toggleAutoUpdate,
		lowBatteryThreshold,
		handleThresholdChange,
		timeFormat24h,
		toggleTimeFormat24h,
		showUpdateIndicator,
		toggleUpdateIndicator,
		scale,
		handleScaleChange,
		cornersEnabled,
		toggleCorners,
		edgeShineEnabled,
		toggleEdgeShine,

		// Theme
		themeMode,
		handleThemeModeChange,
		themeColor,
		handleThemeColorChange,
		themeOpacity,
		handleOpacityChange,
		themeBlur,
		handleBlurChange,
		themeAnimated,
		handleAnimatedChange,
		themeSaturation,
		handleSaturationChange,
		themeBrightness,
		handleBrightnessChange,

		// Notch
		notchMode,
		setNotchModeValue,
		notchEdgeDelay,
		handleNotchEdgeDelayChange,
		overlayEdgeDelay,
		handleOverlayEdgeDelayChange,
		calendarMondayFirst,
		toggleCalendarMondayFirst,
		calendarEnabled,
		toggleCalendar,
		controlsPanelEnabled,
		toggleControlsPanel,
		devicesPanelEnabled,
		toggleDevicesPanel,
		notesPanelEnabled,
		toggleNotesPanel,
		clipboardPanelEnabled,
		toggleClipboardPanel,
		clipboardPersist,
		toggleClipboardPersist,
		systemPanelEnabled,
		toggleSystemPanel,
		enabledPanelCount,
		notchTimerEnabled,
		toggleNotchTimer,
		timerSoundEnabled,
		toggleTimerSound,
		musicModeEnabled,
		toggleMusicMode,
		notchRememberPanel,
		notchDefaultPanel,
		changeNotchOpening,
		musicCompactNotch,
		toggleMusicCompactNotch,
		shelfPersist,
		toggleShelfPersist,
		mediaLayout,
		toggleMediaLayout,
		glowEnabled,
		toggleAmbience,
		notchGlow,
		changeNotchGlow,
		notchGlowReactive,
		toggleNotchGlowReactive,
		notchGlowAlways,
		toggleNotchGlowAlways,
		notchTransfersEnabled,
		toggleNotchTransfers,
		mediaCompactGlowEnabled,
		toggleCompactGlow,
		mediaVisualizerEnabled,
		toggleVisualizer,
		notchMonitors,
		setNotchMonitorsValue,
		notchMonitorIds,
		toggleNotchMonitorId,
		notchMonitorModes,
		setNotchMonitorMode,
		notchMediaAllDisplays,
		toggleNotchMediaAllDisplays,

		// Weather
		weatherEnabled,
		searchEnabled,
		toggleSearch,
		searchHotkey,
		changeSearchHotkey,
		searchHotkeyNotice,
		searchEngine,
		searchUrl,
		changeSearchUrl,
		changeSearchEngine,
		searchFiles,
		toggleSearchFiles,
		remindersEnabled,
		dayGreeting,
		toggleDayGreeting,
		toggleReminders,
		lyricsEnabled,
		toggleLyrics,
		notchWeatherEnabled,
		toggleNotchWeather,
		privacyIndicator,
		togglePrivacyIndicator,
		statusAlways,
		toggleStatusAlways,
		capturesEnabled,
		toggleCaptures,
		controlButtons,
		changeControlButtons,
		dockLens,
		toggleDockLens,
		whatsNewSeen,
		markWhatsNewSeen,
		tempUnitFahrenheit,
		toggleTempUnit,
		cityName,
		setCityName: setCityQuery,
		citySearchResults,
		showCityDropdown,
		setShowCityDropdown,
		selectCity,
		citySearch,
		cancelCitySearch,
		leaveCityField,
		handleCityClear,

		// Widgets
		statusWidgets: shownWidgets,
		handleWidgetsChange,

		// Dock
		dockEnabled,
		toggleDock,
		dockMode,
		setDockModeValue,
		dockEdgeDelay,
		handleDockEdgeDelayChange,
		dockPreviewEnabled,
		toggleDockPreview,
		dockShowBackgroundApps,
		dockMonitors,
		setDockMonitorsValue,
		dockMonitorIds,
		toggleDockMonitorId,
		dockMonitorModes,
		setDockMonitorMode,
		dockPerMonitorApps,
		toggleDockPerMonitorApps,
		dockShowHiddenIcons,
		toggleDockShowHiddenIcons,
		toggleDockShowBackgroundApps,
		dockIconOnly,
		toggleDockIconOnly,
		dockIconStyle,
		dockActiveStyle,
		handleDockActiveStyleChange,
		dockIconTone,
		handleDockIconStyleChange,
		dockBadges,
		toggleDockBadges,
		dockSeparatorEnabled,
		toggleDockSeparator,
		startIcon,
		handleStartIconChange,
		dockAdaptive,
		toggleDockAdaptive,
		dockWinNumberEnabled,
		toggleDockWinNumber,
		dockExtrasPosition,
		handleDockExtrasPositionChange,
		dockExtrasDrives,
		toggleDockExtrasDrives,
		dockExtrasHiddenDrives,
		toggleDockExtrasDrive,
		dockExtrasRecycleBin,
		toggleDockExtrasRecycleBin,
		dockTaskView,
		toggleDockTaskView,
		dockFolderStack,
		toggleDockFolderStack,
		dockExtrasFolders,
		toggleDockExtraFolder,
		dockExtrasCustomFolders,
		handleAddDockExtraFolder,
		handleRemoveDockExtraFolder,
		dockGroups,
		handleCreateDockGroup,
		handleUpdateDockGroup,
		handleRemoveDockGroups,

		// Profiles
		profilesEnabled,
		toggleProfilesEnabled,
		profiles,
		profileActive,
		advanced,
		setAdvancedMode,
		canUndo,
		undoLast,
		resetRow,
		resetTab,
		rowSwitch,
		saveLook: (entries: Record<string, string>) =>
			enqueueSave(entries, () => saveSettings(entries)),
		profileTarget,
		setProfileTarget,
		handleUpdateProfile,
		handleTryProfile,
		handleStopTrial,
		handleSaveCurrentAsProfile,
		handleRemoveProfiles,
		handleProfileRules,

		// Overlays
		volumeOverlayEnabled,
		toggleVolumeOverlay,
		volumeEdgeEnabled,
		toggleVolumeEdge,
		brightnessOverlayEnabled,
		toggleBrightnessOverlay,
		brightnessEdgeEnabled,
		toggleBrightnessEdge,
		volumeOverlayPosition,
		handleVolumeOverlayPositionChange,
		brightnessOverlayPosition,
		handleBrightnessOverlayPositionChange,

		// Updates
		updateStatus,
		updateVersion,
		appVersion,
		checkForUpdates,
		installUpdate,

		// Import / Export
		exportStatus,
		importStatus,
		handleExportSettings,
		handleImportSettings,

		// Utilities
		restartBloom: () => invoke("restart_bloom"),
		resetToDefaults,
		quitBloom: () => invoke("quit_bloom")
	});
}
