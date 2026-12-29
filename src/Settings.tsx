import { t, useTranslation, initI18n } from "./i18n";
import { Motion } from "./components/Motion";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { fillMirror } from "./hooks/settingsMirror";
import { hasNews } from "./updater";
import {
	memo,
	StrictMode,
	Suspense,
	useMemo,
	useState,
	useEffect,
	useRef,
	useCallback,
	type KeyboardEvent,
	type SyntheticEvent
} from "react";
import { createRoot } from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
	Info,
	ListFilter,
	Megaphone,
	MonitorPlay,
	Palette,
	PanelBottom,
	PanelTop,
	Settings,
	SlidersVertical,
	Sparkles,
	Undo2,
	Wrench,
	X
} from "lucide-react";
import { loadedAhead } from "./loadedAhead";
import { SettingsSearch } from "./settings/SettingsSearch";
import { settingNow, useSettingsRead } from "./hooks/useSettingStore";
import { changedFrom, settingsOfTab } from "./settings/rowSettings";
import { useSettings } from "./settings/useSettings";
import { GeneralTab } from "./settings/GeneralTab";
import type { SettingsTab } from "./settings/types";
import { Segments } from "./settings/controls";
import { revealRow } from "./settings/SettingRow";
import { SettingsViewContext, type SettingsView } from "./settings/settingsView";
import { NORMAL_PROFILE_ID, ownProfile, parseProfiles, TRIAL_PROFILE_ID } from "./profiles";
import { useAnnouncement } from "./hooks/useAnnouncement";
import { initTheme } from "./theme";
import "./Settings.css";

const [WhatsNewTab, loadWhatsNew] = loadedAhead(
	async () => (await import("./settings/WhatsNewTab")).WhatsNewTab
);
const [AppearanceTab, loadAppearance] = loadedAhead(
	async () => (await import("./settings/AppearanceTab")).AppearanceTab
);
const [NotchTab, loadNotch] = loadedAhead(
	async () => (await import("./settings/NotchTab")).NotchTab
);
const [DockTab, loadDock] = loadedAhead(async () => (await import("./settings/DockTab")).DockTab);
const [OverlaysTab, loadOverlays] = loadedAhead(
	async () => (await import("./settings/OverlaysTab")).OverlaysTab
);
const [ToolsTab, loadTools] = loadedAhead(
	async () => (await import("./settings/ToolsTab")).ToolsTab
);
const [AboutTab, loadAbout] = loadedAhead(
	async () => (await import("./settings/AboutTab")).AboutTab
);
const [FeaturePreview, loadPreview] = loadedAhead(
	async () => (await import("./settings/FeaturePreview")).FeaturePreview
);
/** Each tab comes the first time it is opened. The first one is already here. */
const LOAD: Record<SettingsTab, () => Promise<unknown>> = {
	whatsnew: loadWhatsNew,
	general: async () => {},
	appearance: loadAppearance,
	notch: loadNotch,
	dock: loadDock,
	overlays: loadOverlays,
	tools: loadTools,
	about: loadAbout
};
/** The tabs with scenes of their own (see FeaturePreview). */
const PREVIEWED: SettingsTab[] = ["general", "appearance", "notch", "dock", "overlays"];

/** Where it is open from the start: what they change is seen at once. */
const VISUAL: SettingsTab[] = ["appearance", "notch", "dock", "overlays"];
/** The tabs that show less in Essential, and can be restored. */
const SHORTENED: SettingsTab[] = ["general", ...VISUAL, "tools"];
// Without the "bloom-" prefix: it is of this window, not a setting.
const PREVIEW_KEY = "settings-preview";

const appWindow = getCurrentWebviewWindow();

const TABS: { id: SettingsTab; icon: typeof Settings; startsGroup?: boolean }[] = [
	{ id: "general", icon: Settings },
	{ id: "appearance", icon: Palette, startsGroup: true },
	{ id: "notch", icon: PanelTop },
	{ id: "dock", icon: PanelBottom },
	{ id: "overlays", icon: SlidersVertical },
	{ id: "tools", icon: Wrench },
	{ id: "about", icon: Info, startsGroup: true },
	{ id: "whatsnew", icon: Sparkles }
];
/** With news nobody has seen, they go first. */
const TABS_WITH_NEWS = [TABS[TABS.length - 1], ...TABS.slice(0, -1)];

function getTAB_COPY(): Record<SettingsTab, string> {
	return {
		whatsnew: t("settings.plus.whatsNewCopy"),
		general: t("ui.settings.theEssentialsForHowBloomStartsAndRuns"),
		appearance: t("ui.settings.makeEverySurfaceFeelAtHomeOnYourDesktop"),
		notch: t("ui.settings.chooseWhatAppearsAtTheTopOfYourScreen"),
		dock: t("ui.settings.shapeTheTaskbarReplacementAroundYourWorkflow"),
		overlays: t("ui.settings.keepQuickControlsVisibleOnlyWhenYouNeedThem"),
		tools: t("settings.plus.tools.copy"),
		about: t("ui.settings.versionUpdatesAndYourSettingsData")
	};
}

/** The list of tabs. Only the open one takes the Tab key; the arrows go through the rest. */
const Sidebar = memo(function Sidebar({
	tabs,
	active,
	onSelect
}: {
	tabs: typeof TABS;
	active: SettingsTab;
	onSelect: (tab: SettingsTab) => void;
}) {
	useTranslation();
	const list = useRef<HTMLDivElement>(null);
	const onKeyDown = (e: KeyboardEvent) => {
		const at = tabs.findIndex(({ id }) => id === active);
		const last = tabs.length - 1;
		const to = {
			ArrowDown: at === last ? 0 : at + 1,
			ArrowUp: at === 0 ? last : at - 1,
			Home: 0,
			End: last
		}[e.key];
		if (to === undefined) return;
		e.preventDefault();
		onSelect(tabs[to].id);
		list.current?.querySelectorAll("button")[to]?.focus();
	};
	return (
		<div
			ref={list}
			className="sidebar-tabs"
			role="tablist"
			aria-orientation="vertical"
			aria-label={t("settings.title")}
			onKeyDown={onKeyDown}
		>
			{tabs.map(({ id, icon: Icon, startsGroup }) => (
				<button
					key={id}
					type="button"
					id={`tab-${id}`}
					role="tab"
					aria-selected={active === id}
					aria-controls="settings-panel"
					tabIndex={active === id ? 0 : -1}
					className={`sidebar-tab${startsGroup ? " starts-group" : ""}`}
					onClick={() => onSelect(id)}
					aria-label={t(`settings.tabs.${id}`)}
					title={t(`settings.tabs.${id}`)}
				>
					<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
					<span>{t(`settings.tabs.${id}`)}</span>
				</button>
			))}
		</div>
	);
});

/** What Settings is drawn for, before the scale. */
const WIDTH = 740;
const HEIGHT = 560;

/** The scale that fits the window, which Windows may have made smaller than what was asked. */
function useFit(scale: number) {
	const [size, setSize] = useState([window.innerWidth, window.innerHeight]);
	useEffect(() => {
		const measure = () => setSize([window.innerWidth, window.innerHeight]);
		window.addEventListener("resize", measure);
		return () => window.removeEventListener("resize", measure);
	}, []);
	const [width, height] = size;
	// Under 100 % only for who chose it: the text has to stay readable.
	const zoom = Math.max(Math.min(scale, 1), Math.min(scale, width / WIDTH, height / HEIGHT));
	return { zoom, narrow: width / zoom < 680, short: height / zoom < 500 };
}

type Settings = ReturnType<typeof useSettings>;

/** Few settings or all of them. The search always looks through all. */
function ModeSwitch({ settings, narrow }: { settings: Settings; narrow: boolean }) {
	const { advanced, setAdvancedMode } = settings;
	if (narrow) {
		const label = t(advanced ? "settings.plus.view.essential" : "settings.plus.view.advanced");
		return (
			<button
				type="button"
				className="settings-icon-button sidebar-mode"
				aria-label={label}
				title={label}
				onClick={() => setAdvancedMode(!advanced)}
			>
				<ListFilter size={16} strokeWidth={1.75} aria-hidden="true" />
			</button>
		);
	}
	return (
		<div className="sidebar-mode" title={t("settings.plus.view.modeDesc")}>
			<Segments
				value={advanced ? "advanced" : "essential"}
				options={[
					{ value: "essential", label: t("settings.plus.view.essential") },
					{ value: "advanced", label: t("settings.plus.view.advanced") }
				]}
				onChange={(mode) => setAdvancedMode(mode === "advanced")}
			/>
		</div>
	);
}

/** With a profile in effect: where what changes now is kept. */
function ProfileTip({ settings }: { settings: Settings }) {
	const { profileActive, profilesEnabled, profiles, profileTarget } = settings;
	if (!profilesEnabled) return null;
	const list = parseProfiles(profiles);
	const profile = list.find(({ id }) => id === profileActive);
	if (profile?.id === TRIAL_PROFILE_ID) {
		return (
			<div className="settings-tip" role="status">
				<span>{t("settings.plus.profiles.trying", { name: profile.name })}</span>
				<button type="button" className="settings-button" onClick={settings.handleStopTrial}>
					{t("settings.plus.profiles.stopTrial")}
				</button>
			</div>
		);
	}
	if (!profile || !ownProfile(profileActive)) return null;
	const hasNormal = list.some(({ id }) => id === NORMAL_PROFILE_ID);
	return (
		<div className="settings-tip" role="group" aria-label={t("settings.general.profiles")}>
			<span>{t("settings.plus.profiles.inEffect", { name: profile.name })}</span>
			{hasNormal && (
				<Segments
					value={profileTarget}
					options={[
						{ value: "profile", label: profile.name },
						{ value: "normal", label: t("settings.general.profilesNormal") }
					]}
					onChange={settings.setProfileTarget}
				/>
			)}
		</div>
	);
}

/** Every setting of the tab back to its default, while one is away from it. */
function ResetTab({ tab, onReset }: { tab: SettingsTab; onReset: (tab: string) => void }) {
	const own = settingsOfTab(tab);
	const changed = useSettingsRead(own, () => Object.keys(changedFrom(own, settingNow)).length > 0);
	return (
		<button
			type="button"
			className="settings-button"
			disabled={!changed}
			onClick={() => onReset(tab)}
		>
			{t("settings.plus.view.resetTab")}
		</button>
	);
}

function SettingsApp() {
	const { locale } = useTranslation();
	// What a screen reader calls the window.
	useEffect(() => {
		document.title = t("settings.title");
	}, [locale]);
	const [activeTab, setActiveTab] = useState<SettingsTab>("general");
	// The one asked for last. The one open stays until it is here.
	const wantedTab = useRef<SettingsTab>("general");
	const openTab = useCallback(async (tab: SettingsTab) => {
		wantedTab.current = tab;
		await LOAD[tab]();
		if (wantedTab.current === tab) setActiveTab(tab);
	}, []);
	// Until the user says otherwise, open in the tabs that change how Bloom looks.
	const [previewWanted, setPreviewWanted] = useState(() => localStorage.getItem(PREVIEW_KEY));
	// The tabs of Essential where the user asked for the rest.
	const [wholeTabs, setWholeTabs] = useState<SettingsTab[]>([]);
	const [previewFocus, setPreviewFocus] = useState("");
	const contentRef = useRef<HTMLDivElement>(null);
	const settings = useSettings();
	const { markWhatsNewSeen, whatsNewSeen, appVersion, isLoaded } = settings;
	const autoOpenedRef = useRef(false);
	const [newsFirst, setNewsFirst] = useState(false);
	// Starts in "Novedades" while its news were not seen. After an update the splash opens this window.
	useEffect(() => {
		if (autoOpenedRef.current || !isLoaded || !appVersion) return;
		autoOpenedRef.current = true;
		if (!hasNews(whatsNewSeen, appVersion)) return;
		// They stay there until the window closes, though opening them marks them as seen.
		setNewsFirst(true);
		void openTab("whatsnew");
	}, [isLoaded, appVersion, whatsNewSeen]);
	useEffect(() => {
		if (activeTab === "whatsnew" && isLoaded && appVersion && whatsNewSeen !== appVersion)
			markWhatsNewSeen(appVersion);
	}, [activeTab, isLoaded, appVersion, whatsNewSeen, markWhatsNewSeen]);

	// Jump to a tab and, if given, to the row with that data-preview-id.
	const pendingRowRef = useRef<string | null>(null);
	const [goToTick, setGoToTick] = useState(0);
	const onGoTo = useCallback(async (tab: string, previewId?: string) => {
		await openTab(tab as SettingsTab);
		if (wantedTab.current !== tab) return;
		// The row may be one Essential leaves out.
		if (previewId) setWholeTabs((tabs) => [...tabs, tab as SettingsTab]);
		pendingRowRef.current = previewId ?? null;
		setGoToTick((n) => n + 1);
	}, []);
	useEffect(() => {
		if (!isLoaded) return;
		document.documentElement.dataset.settingsReady = "true";
		document.getElementById("settings-loading")?.setAttribute("aria-hidden", "true");
		document.getElementById("root")?.setAttribute("aria-busy", "false");
	}, [isLoaded]);
	const closingRef = useRef(false);
	const [isClosing, setIsClosing] = useState(false);
	const { flushPendingSaves } = settings;
	const closeSettings = useCallback(async () => {
		if (closingRef.current) return;
		closingRef.current = true;
		setIsClosing(true);
		try {
			if (await flushPendingSaves()) await invoke("close_settings_window");
		} catch (error) {
			console.error("Failed to close Settings:", error);
		} finally {
			closingRef.current = false;
			setIsClosing(false);
		}
	}, [flushPendingSaves]);

	useEffect(() => {
		const unlisten = appWindow.onCloseRequested((event) => {
			event.preventDefault();
			return closeSettings();
		});
		return () => {
			void unlisten.then((fn) => fn());
		};
	}, [closeSettings]);
	// Esc closes the window, unless whatever has the focus uses it first.
	useEffect(() => {
		const onKeyDown = (e: globalThis.KeyboardEvent) => {
			if (e.key !== "Escape" || e.defaultPrevented) return;
			// Typing in a field, or choosing from an open list.
			const typing = "input:not([type=checkbox], [type=radio], [type=range]), option";
			if ((e.target as HTMLElement).matches(typing)) return;
			void closeSettings();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [closeSettings]);
	const { announcement, dismissed, dismiss } = useAnnouncement();
	const fit = useFit(settings.scale);
	const previewOpen =
		PREVIEWED.includes(activeTab) &&
		(previewWanted ? previewWanted === "on" : VISUAL.includes(activeTab) && !fit.short);
	const togglePreview = () => {
		const next = previewOpen ? "off" : "on";
		localStorage.setItem(PREVIEW_KEY, next);
		setPreviewWanted(next);
	};

	const { undoLast, resetRow, advanced } = settings;
	useEffect(() => {
		const onKeyDown = (e: globalThis.KeyboardEvent) => {
			if (!e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== "z") return;
			// In a field it undoes what was typed.
			const typing = "textarea, input:not([type=checkbox], [type=radio], [type=range])";
			if ((e.target as HTMLElement).matches(typing)) return;
			e.preventDefault();
			void undoLast();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [undoLast]);

	const shortened = SHORTENED.includes(activeTab);
	const short = shortened && !advanced && !wholeTabs.includes(activeTab);
	useEffect(() => setWholeTabs([]), [advanced]);
	const view = useMemo<SettingsView>(
		() => ({ tab: activeTab, short, reset: (id) => resetRow(`${activeTab}:${id}`) }),
		[activeTab, short, resetRow]
	);

	useEffect(() => {
		return initTheme();
	}, []);

	useEffect(() => {
		const preventContext = (e: MouseEvent) => e.preventDefault();
		document.addEventListener("contextmenu", preventContext as any);

		appWindow
			.setEffects({
				effects: ["mica" as Effect],
				state: "active" as any
			})
			.catch(() => {});

		return () => {
			document.removeEventListener("contextmenu", preventContext as any);
		};
	}, []);

	useEffect(() => {
		invoke("resize_settings_window", {
			width: WIDTH * settings.scale,
			height: HEIGHT * settings.scale
		}).catch(console.error);
	}, [settings.scale]);

	useEffect(() => {
		if (contentRef.current) contentRef.current.scrollTop = 0;
	}, [activeTab]);

	useEffect(() => {
		const id = pendingRowRef.current;
		pendingRowRef.current = null;
		const row = id && contentRef.current ? revealRow(contentRef.current, id) : null;
		if (!row) return;
		// A frame later: the options that hid the row are open by then.
		const frame = requestAnimationFrame(() => {
			const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			row.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
			row
				.querySelector<HTMLElement>("input, select, button:not(.setting-reset)")
				?.focus({ preventScroll: true });
			row.classList.add("setting-highlight");
		});
		const timer = window.setTimeout(() => row.classList.remove("setting-highlight"), 1500);
		return () => {
			cancelAnimationFrame(frame);
			window.clearTimeout(timer);
			row.classList.remove("setting-highlight");
		};
	}, [activeTab, goToTick]);

	// The live preview shows the scene of the row that was just touched.
	const showInPreview = (event: SyntheticEvent) => {
		const control = (event.target as HTMLElement).closest("input, select, button");
		const id = control?.closest<HTMLElement>("[data-preview-id]")?.dataset.previewId;
		if (id && previewOpen) setPreviewFocus(`${activeTab}:${id}`);
	};

	return (
		<div
			className={`settings-container${fit.narrow ? " is-narrow" : ""}${fit.short ? " is-short" : ""}`}
			style={{ zoom: fit.zoom }}
			inert={isClosing}
		>
			<aside className="settings-sidebar">
				<div className="settings-brand" data-tauri-drag-region>
					<img src="/bloom.png" alt="" width={22} height={22} draggable={false} />
					<span>Bloom Plus</span>
				</div>
				<SettingsSearch
					onGoTo={onGoTo}
					switchOf={settings.rowSwitch}
					autostart={settings.autostart}
				/>
				<Sidebar tabs={newsFirst ? TABS_WITH_NEWS : TABS} active={activeTab} onSelect={openTab} />
				<ModeSwitch settings={settings} narrow={fit.narrow} />
			</aside>

			<main
				className="settings-main"
				id="settings-panel"
				role="tabpanel"
				aria-labelledby={`tab-${activeTab}`}
			>
				<header className="settings-header" data-tauri-drag-region>
					<div className="settings-header-text">
						<h1>{t(`settings.tabs.${activeTab}`)}</h1>
						<p>{getTAB_COPY()[activeTab]}</p>
					</div>
					<button
						type="button"
						className="settings-icon-button"
						disabled={!settings.canUndo}
						aria-label={t("settings.plus.view.undo")}
						title={t("settings.plus.view.undo")}
						onClick={() => void undoLast()}
					>
						<Undo2 size={16} strokeWidth={1.75} aria-hidden="true" />
					</button>
					{PREVIEWED.includes(activeTab) && (
						<button
							type="button"
							className="settings-button"
							aria-pressed={previewOpen}
							onClick={() => void loadPreview().then(togglePreview)}
						>
							<MonitorPlay size={14} strokeWidth={1.75} aria-hidden="true" />
							{t("ui.featurePreview.preview")}
						</button>
					)}
					<button
						type="button"
						className="settings-icon-button"
						aria-label={t("settings.closeTitle")}
						title={t("settings.closeTitle")}
						onClick={() => void closeSettings()}
					>
						<X size={16} strokeWidth={1.75} aria-hidden="true" />
					</button>
				</header>
				{previewOpen && (
					<Suspense>
						<FeaturePreview
							key={activeTab}
							tab={activeTab}
							settings={settings}
							focus={previewFocus}
						/>
					</Suspense>
				)}
				<div
					className="settings-content"
					ref={contentRef}
					onChangeCapture={showInPreview}
					onClickCapture={showInPreview}
				>
					{settings.saveError && (
						<div className="settings-save-error" role="alert">
							<span>
								{t("ui.settings.changesCouldNotBeSavedYourSavedSettingsHaveBeen")}
								{settings.saveErrorDetail && <small>{settings.saveErrorDetail}</small>}
							</span>
							<button
								type="button"
								className="settings-icon-button"
								onClick={settings.dismissSaveError}
								aria-label={t("ui.settings.dismissSaveError")}
							>
								<X size={14} strokeWidth={2} aria-hidden="true" />
							</button>
						</div>
					)}
					{announcement && !dismissed && (
						<div className={`announcement-banner severity-${announcement.severity}`}>
							<Megaphone size={14} aria-hidden="true" />
							<div className="announcement-banner-text">
								<span className="announcement-banner-title">{announcement.title}</span>
								{announcement.body && (
									<span className="announcement-banner-body">{announcement.body}</span>
								)}
							</div>
							{announcement.url && (
								<button
									type="button"
									className="settings-button"
									onClick={() => openUrl(announcement.url!)}
								>
									{t("common.learnMore")}
								</button>
							)}
							<button
								type="button"
								className="settings-icon-button"
								onClick={dismiss}
								aria-label={t("common.dismiss")}
								title={t("common.dismiss")}
							>
								<X size={13} strokeWidth={2} aria-hidden="true" />
							</button>
						</div>
					)}
					<ProfileTip settings={settings} />
					<div key={activeTab} className="settings-page">
						<SettingsViewContext value={view}>
							<Suspense>
								{activeTab === "whatsnew" && <WhatsNewTab settings={settings} onGoTo={onGoTo} />}
								{activeTab === "general" && <GeneralTab settings={settings} />}
								{activeTab === "appearance" && (
									<AppearanceTab
										themeMode={settings.themeMode}
										handleThemeModeChange={settings.handleThemeModeChange}
										themeColor={settings.themeColor}
										handleThemeColorChange={settings.handleThemeColorChange}
										themeOpacity={settings.themeOpacity}
										handleOpacityChange={settings.handleOpacityChange}
										themeBlur={settings.themeBlur}
										handleBlurChange={settings.handleBlurChange}
										themeAnimated={settings.themeAnimated}
										handleAnimatedChange={settings.handleAnimatedChange}
										themeSaturation={settings.themeSaturation}
										handleSaturationChange={settings.handleSaturationChange}
										themeBrightness={settings.themeBrightness}
										handleBrightnessChange={settings.handleBrightnessChange}
										cornersEnabled={settings.cornersEnabled}
										toggleCorners={settings.toggleCorners}
										edgeShineEnabled={settings.edgeShineEnabled}
										toggleEdgeShine={settings.toggleEdgeShine}
										scale={settings.scale}
										handleScaleChange={settings.handleScaleChange}
										saveLook={settings.saveLook}
									/>
								)}
								{activeTab === "notch" && <NotchTab settings={settings} />}
								{activeTab === "dock" && <DockTab settings={settings} />}
								{activeTab === "overlays" && <OverlaysTab settings={settings} />}
								{activeTab === "tools" && <ToolsTab settings={settings} />}
								{activeTab === "about" && (
									<AboutTab
										appVersion={settings.appVersion}
										exportStatus={settings.exportStatus}
										importStatus={settings.importStatus}
										handleExportSettings={settings.handleExportSettings}
										handleImportSettings={settings.handleImportSettings}
										onGoTo={onGoTo}
									/>
								)}
							</Suspense>
						</SettingsViewContext>
						{shortened && (
							<div className="settings-page-end">
								{short && (
									<button
										type="button"
										className="settings-button"
										onClick={() => setWholeTabs((tabs) => [...tabs, activeTab])}
									>
										{t("settings.plus.view.more")}
									</button>
								)}
								<ResetTab tab={activeTab} onReset={settings.resetTab} />
							</div>
						)}
					</div>
				</div>
			</main>
		</div>
	);
}

void fillMirror().then(async () => {
	await initI18n();
	createRoot(document.getElementById("root") as HTMLElement).render(
		<StrictMode>
			<Motion>
				<ErrorBoundary name="settings">
					<SettingsApp />
				</ErrorBoundary>
			</Motion>
		</StrictMode>
	);
});
