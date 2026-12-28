import { t, useTranslation, initI18n } from "./i18n";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { fillMirror } from "./hooks/settingsMirror";
import { hasNews } from "./updater";
import {
	StrictMode,
	useState,
	useEffect,
	useRef,
	useCallback,
	type KeyboardEvent,
	type SyntheticEvent
} from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Effect } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
	Info,
	Megaphone,
	MonitorPlay,
	Palette,
	PanelBottom,
	PanelTop,
	Plug,
	Settings,
	SlidersVertical,
	Sparkles,
	X
} from "lucide-react";
import { IntegrationsTab } from "./settings/IntegrationsTab";
import { WhatsNewTab } from "./settings/WhatsNewTab";
import { SettingsSearch } from "./settings/SettingsSearch";
import {
	useSettings,
	GeneralTab,
	AppearanceTab,
	NotchTab,
	DockTab,
	OverlaysTab,
	AboutTab
} from "./settings/index";
import type { SettingsTab } from "./settings/index";
import { revealRow } from "./settings/SettingRow";
import { useAnnouncement } from "./hooks/useAnnouncement";
import { initTheme } from "./theme";
import { FeaturePreview, hasPreview } from "./settings/FeaturePreview";
import "./Settings.css";

const appWindow = getCurrentWebviewWindow();

const TABS: { id: SettingsTab; icon: typeof Settings; startsGroup?: boolean }[] = [
	{ id: "whatsnew", icon: Sparkles },
	{ id: "general", icon: Settings },
	{ id: "appearance", icon: Palette, startsGroup: true },
	{ id: "notch", icon: PanelTop },
	{ id: "dock", icon: PanelBottom },
	{ id: "overlays", icon: SlidersVertical },
	{ id: "integrations", icon: Plug, startsGroup: true },
	{ id: "about", icon: Info }
];

function getTAB_COPY(): Record<SettingsTab, string> {
	return {
		whatsnew: t("settings.plus.whatsNewCopy"),
		general: t("ui.settings.theEssentialsForHowBloomStartsAndRuns"),
		appearance: t("ui.settings.makeEverySurfaceFeelAtHomeOnYourDesktop"),
		notch: t("ui.settings.chooseWhatAppearsAtTheTopOfYourScreen"),
		dock: t("ui.settings.shapeTheTaskbarReplacementAroundYourWorkflow"),
		overlays: t("ui.settings.keepQuickControlsVisibleOnlyWhenYouNeedThem"),
		integrations: t("ui.settings.connectYourAppsAndServicesToBloom"),
		about: t("ui.settings.versionUpdatesAndYourSettingsData")
	};
}

/** The list of tabs. Only the open one takes the Tab key; the arrows go through the rest. */
function Sidebar({
	active,
	onSelect
}: {
	active: SettingsTab;
	onSelect: (tab: SettingsTab) => void;
}) {
	const list = useRef<HTMLDivElement>(null);
	const onKeyDown = (e: KeyboardEvent) => {
		const at = TABS.findIndex(({ id }) => id === active);
		const last = TABS.length - 1;
		const to = {
			ArrowDown: at === last ? 0 : at + 1,
			ArrowUp: at === 0 ? last : at - 1,
			Home: 0,
			End: last
		}[e.key];
		if (to === undefined) return;
		e.preventDefault();
		onSelect(TABS[to].id);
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
			{TABS.map(({ id, icon: Icon, startsGroup }) => (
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
				>
					<Icon size={16} strokeWidth={1.75} aria-hidden="true" />
					{t(`settings.tabs.${id}`)}
				</button>
			))}
		</div>
	);
}

function SettingsApp() {
	const { locale } = useTranslation();
	// What a screen reader calls the window.
	useEffect(() => {
		document.title = t("settings.title");
	}, [locale]);
	const [activeTab, setActiveTab] = useState<SettingsTab>("general");
	const [previewOpen, setPreviewOpen] = useState(false);
	const [previewFocus, setPreviewFocus] = useState("");
	const contentRef = useRef<HTMLDivElement>(null);
	const settings = useSettings();
	const { markWhatsNewSeen, whatsNewSeen, appVersion, isLoaded } = settings;
	const autoOpenedRef = useRef(false);
	// Starts in "Novedades" while its news were not seen. After an update the splash opens this window.
	useEffect(() => {
		if (autoOpenedRef.current || !isLoaded || !appVersion) return;
		autoOpenedRef.current = true;
		if (hasNews(whatsNewSeen, appVersion)) setActiveTab("whatsnew");
	}, [isLoaded, appVersion, whatsNewSeen]);
	useEffect(() => {
		if (activeTab === "whatsnew" && isLoaded && appVersion && whatsNewSeen !== appVersion)
			markWhatsNewSeen(appVersion);
	}, [activeTab, isLoaded, appVersion, whatsNewSeen, markWhatsNewSeen]);

	// Jump to a tab and, if given, to the row with that data-preview-id.
	const pendingRowRef = useRef<string | null>(null);
	const [goToTick, setGoToTick] = useState(0);
	const onGoTo = useCallback((tab: string, previewId?: string) => {
		pendingRowRef.current = previewId ?? null;
		setActiveTab(tab as SettingsTab);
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
			width: 740 * settings.scale,
			height: 560 * settings.scale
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
			row.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true });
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
		<div className="settings-container" style={{ zoom: settings.scale }} inert={isClosing}>
			<aside className="settings-sidebar">
				<div className="settings-brand" data-tauri-drag-region>
					<img src="/bloom.png" alt="" width={22} height={22} draggable={false} />
					<span>Bloom Plus</span>
				</div>
				<SettingsSearch onGoTo={onGoTo} />
				<Sidebar active={activeTab} onSelect={setActiveTab} />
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
					{hasPreview(activeTab) && (
						<button
							type="button"
							className="settings-button"
							aria-pressed={previewOpen}
							onClick={() => setPreviewOpen(!previewOpen)}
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
				{previewOpen && hasPreview(activeTab) && (
					<FeaturePreview
						key={activeTab}
						tab={activeTab}
						settings={settings}
						focus={previewFocus}
					/>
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
					<div key={activeTab} className="settings-page">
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
							/>
						)}
						{activeTab === "notch" && <NotchTab settings={settings} />}
						{activeTab === "dock" && <DockTab settings={settings} />}
						{activeTab === "overlays" && <OverlaysTab settings={settings} />}
						{activeTab === "integrations" && (
							<IntegrationsTab
								agentAlertsEnabled={settings.agentAlertsEnabled}
								onToggleAgentAlerts={settings.toggleAgentAlerts}
							/>
						)}
						{activeTab === "about" && (
							<AboutTab
								appVersion={settings.appVersion}
								exportStatus={settings.exportStatus}
								importStatus={settings.importStatus}
								handleExportSettings={settings.handleExportSettings}
								handleImportSettings={settings.handleImportSettings}
							/>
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
			<MotionConfig reducedMotion="user">
				<ErrorBoundary name="settings">
					<SettingsApp />
				</ErrorBoundary>
			</MotionConfig>
		</StrictMode>
	);
});
