import { t, useTranslation, getFormatLocale } from "../i18n";
import { memo, useEffect, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { m } from "framer-motion";
import {
	ArrowUpDown,
	BatteryFull,
	BatteryWarning,
	CloudSun,
	Cpu,
	HardDrive,
	MemoryStick,
	Music2,
	RotateCcw
} from "lucide-react";
import { EdgeSurface } from "../components/EdgeSurface";
import { BrightnessHud, VolumeHud } from "../components/HudCard";
import { DeviceArt, DeviceArtDefs } from "../devices/DeviceArt";
import {
	HUD_EDGE_KEY,
	HUD_LAYOUT_KEY,
	HUD_METER_KEY,
	parseHudEdge,
	parseHudLayout,
	parseHudMeter
} from "../hudLayout";
import { useSettingBool } from "../hooks/useSettingStore";
import { glowColor } from "../notchGlow";
import type { useSettings } from "./useSettings";
import type { SettingsTab } from "./types";
import { PreviewMediaPlayer } from "./PreviewMediaPlayer";
import { PreviewDock } from "./PreviewDock";
import { useStored } from "./storeControls";
import "../App.css";
import "../Dock.css";

/** What the scenes are drawn from: anything else may change without them. */
const DRAWN = [
	"brightnessEdgeEnabled",
	"brightnessOverlayEnabled",
	"brightnessOverlayPosition",
	"cornersEnabled",
	"dockActiveStyle",
	"dockAdaptive",
	"dockBadges",
	"dockEnabled",
	"dockExtrasCustomFolders",
	"dockExtrasDrives",
	"dockExtrasFolders",
	"dockExtrasHiddenDrives",
	"dockExtrasPosition",
	"dockExtrasRecycleBin",
	"dockIconOnly",
	"dockIconStyle",
	"dockIconTone",
	"dockMode",
	"dockPreviewEnabled",
	"dockSeparatorEnabled",
	"dockTaskView",
	"glowEnabled",
	"lowBatteryThreshold",
	"mediaCompactGlowEnabled",
	"mediaLayout",
	"mediaVisualizerEnabled",
	"musicCompactNotch",
	"musicModeEnabled",
	"notchGlow",
	"notchMode",
	"scale",
	"showUpdateIndicator",
	"startIcon",
	"statusWidgets",
	"tempUnitFahrenheit",
	"timeFormat24h",
	"volumeEdgeEnabled",
	"volumeOverlayEnabled",
	"volumeOverlayPosition"
] as const;
export type PreviewSettings = Pick<ReturnType<typeof useSettings>, (typeof DRAWN)[number]>;
type Feature =
	| "clock"
	| "battery"
	| "theme"
	| "resting"
	| "device"
	| "music"
	| "player"
	| "dock"
	| "volume"
	| "brightness";

/** The scenes of each tab. The first one opens with it. */
function getFEATURES(): Partial<Record<SettingsTab, { id: Feature; label: string }[]>> {
	return {
		general: [
			{ id: "clock", label: t("ui.featurePreview.clock") },
			{ id: "battery", label: t("ui.featurePreview.batteryAlert") }
		],
		appearance: [{ id: "theme", label: t("settings.groups.theme") }],
		notch: [
			{ id: "resting", label: t("ui.featurePreview.resting") },
			{ id: "device", label: t("ui.featurePreview.deviceAlert") },
			{ id: "music", label: t("ui.dockExtras.music") },
			{ id: "player", label: t("settings.plus.previewPlayer") }
		],
		dock: [{ id: "dock", label: t("settings.tabs.dock") }],
		overlays: [
			{ id: "volume", label: t("notch.music.volume") },
			{ id: "brightness", label: t("notch.commandCenter.brightness") }
		]
	};
}

/** The scene that shows what a row changes; the other rows use the tab's first one. */
const ROW_SCENES: Record<string, Feature> = {
	"general:low-battery-alert": "battery",
	"notch:connected-devices": "device",
	"notch:music-mode": "player",
	"notch:media-layout": "player",
	"notch:ambient-glow": "player",
	"notch:glow-color": "player",
	"notch:compact-mode": "music",
	"notch:visualizer": "music",
	"notch:compact-glow": "music",
	"overlays:brightness-hud": "brightness",
	"overlays:brightness-position": "brightness",
	"overlays:brightness-edge-hover": "brightness"
};

/** What the preview is seen over. */
const BACKDROPS = ["wallpaper", "oled", "light", "vivid"] as const;
type Backdrop = (typeof BACKDROPS)[number];
const BACKDROP_KEY = "settings-preview-backdrop";

interface FeaturePreviewProps {
	tab: SettingsTab;
	settings: PreviewSettings;
	/** `tab:previewId` of the row that was just touched. */
	focus: string;
}

function NotchPreview({
	feature,
	settings,
	runId,
	revealed
}: {
	feature: Feature;
	settings: PreviewSettings;
	runId: number;
	revealed: boolean;
}) {
	useTranslation();
	const [volumeExpanded, setVolumeExpanded] = useState(false);
	const isDevice = feature === "device";
	const isBattery = feature === "battery";
	const isPlayer = feature === "player";
	const isMusic = feature === "music" || isPlayer;
	const showsMusic = feature === "music" && settings.musicCompactNotch;
	const albumArtEnabled = useSettingBool("bloom-media-album-art-enabled", true);
	const glow = settings.glowEnabled
		? glowColor(settings.notchGlow, { accent: "var(--bloom-accent)", wallpaper: null })
		: null;
	const isPeek = feature === "resting" && settings.notchMode === "peek";
	const widgets =
		feature === "resting" ? [...settings.statusWidgets.left, ...settings.statusWidgets.right] : [];
	const width = isDevice
		? 330
		: isBattery
			? 235
			: isPlayer
				? settings.mediaLayout === "compact"
					? 300
					: 340
				: feature === "resting"
					? Math.min(
							420,
							Math.max(300, 200 + widgets.length * 50 - (settings.timeFormat24h ? 16 : 0))
						)
					: showsMusic
						? 230
						: 180;
	const lowBattery = 15 <= settings.lowBatteryThreshold;
	const clock = new Date(2024, 0, 1, 15, 42).toLocaleTimeString(getFormatLocale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: !settings.timeFormat24h
	});
	const renderWidget = (id: string) => {
		if (id === "weather")
			return (
				<span className="passive-feature settings-preview-widget" key={id}>
					<CloudSun size={12} />
					{settings.tempUnitFahrenheit ? "72°F" : "22°C"}
				</span>
			);
		if (id === "battery")
			return (
				<span className="passive-feature settings-preview-widget" key={id}>
					<BatteryFull size={12} />
					85%
				</span>
			);
		if (id === "cpu")
			return (
				<span className="passive-feature settings-preview-widget" key={id}>
					<Cpu size={12} />
					24%
				</span>
			);
		if (id === "ram")
			return (
				<span className="passive-feature settings-preview-widget" key={id}>
					<MemoryStick size={12} />
					48%
				</span>
			);
		if (id === "disk")
			return (
				<span className="passive-feature settings-preview-widget" key={id}>
					<HardDrive size={12} />
					{"120GB"}
				</span>
			);
		if (id === "net")
			return (
				<span className="passive-feature settings-preview-widget" key={id}>
					<ArrowUpDown size={12} />
					{t("ui.featurePreview.1mb")}
				</span>
			);
		return null;
	};
	if (settings.notchMode === "off")
		return <div className="settings-preview-empty">{t("settings5b.previewOff")}</div>;
	if (isMusic && !settings.musicModeEnabled)
		return <div className="settings-preview-empty">{t("ui.featurePreview.musicModeIsOff")}</div>;
	return (
		<m.div
			className={`bloom settings-preview-notch${isPlayer ? " expanded" : ""}`}
			initial={{
				y: settings.notchMode === "fixed" ? -12 : -80,
				opacity: 0,
				width: 40,
				height: 36
			}}
			animate={{
				y: isPeek && !revealed ? -27 : 0,
				opacity: 1,
				width,
				height: isDevice
					? 76
					: isPlayer
						? settings.mediaLayout === "compact"
							? 132 + (volumeExpanded ? 36 : 0)
							: 120
						: 36,
				scale: feature === "theme" ? settings.scale : 1
			}}
			transition={{ type: "spring", stiffness: 450, damping: 32 }}
		>
			<EdgeSurface edge="top" flares />
			{isPlayer && glow && (
				<div className="notch-ambient-glow">
					<div
						className="notch-glow-color"
						style={{ "--notch-glow-color": glow } as CSSProperties}
					/>
				</div>
			)}
			{isPlayer ? (
				<PreviewMediaPlayer
					layout={settings.mediaLayout}
					volumeExpanded={volumeExpanded}
					onVolumeExpandedChange={setVolumeExpanded}
				/>
			) : isDevice ? (
				<m.div
					className="device-alert"
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ delay: 0.18, duration: 0.2 }}
				>
					<DeviceArt art="flash-drive" phase="play" runId={runId} size={60} />
					<div className="device-alert-text">
						<span className="device-alert-name">{t("ui.featurePreview.flashDrive")}</span>
						<span className="device-alert-status">{t("ui.featurePreview.pluggedIn")}</span>
					</div>
				</m.div>
			) : isBattery ? (
				<div className="main-row">
					<div className="main-row-inner">
						<div className="power-pulse-content">
							<BatteryWarning size={16} color={lowBattery ? "#ff453a" : "currentColor"} />
							<span className="label" style={{ color: lowBattery ? "#ff453a" : "inherit" }}>
								{lowBattery ? t("notch.status.lowBattery") : t("notch.status.onBattery")} · 15%
							</span>
						</div>
					</div>
				</div>
			) : isMusic ? (
				<div className="main-row">
					<div className="main-row-inner settings-preview-clock">
						<div className="side-content left">
							{showsMusic && settings.mediaVisualizerEnabled && (
								<div className="visualizer-horizontal settings-preview-static-visualizer">
									<i className="bar-horizontal" />
									<i className="bar-horizontal" />
									<i className="bar-horizontal" />
									<i className="bar-horizontal" />
									<i className="bar-horizontal" />
								</div>
							)}
						</div>
						<div className="time-center settings-preview-time">{clock}</div>
						<div className="side-content right">
							{showsMusic && albumArtEnabled && (
								<div className="album-art-glow-wrapper">
									{settings.mediaCompactGlowEnabled && (
										<span className="settings-preview-album-glow" />
									)}
									<span className="album-art">
										<span className="album-art-inner">
											<span className="album-art-placeholder">
												<Music2 className="music-placeholder-svg-small" />
											</span>
										</span>
									</span>
								</div>
							)}
						</div>
					</div>
				</div>
			) : (
				<div className="main-row">
					<div className="main-row-inner settings-preview-clock">
						<div className="side-content left">
							{feature === "resting" && (
								<div className="passive-features-group">
									{settings.statusWidgets.left.map(renderWidget)}
								</div>
							)}
						</div>
						<div className="time-center settings-preview-time">
							<span>{clock}</span>
							{settings.showUpdateIndicator && (
								<span
									className="settings-preview-update-dot"
									aria-label={t("ui.featurePreview.updateIndicator")}
								/>
							)}
						</div>
						<div className="side-content right">
							{feature === "resting" && (
								<div className="passive-features-group">
									{settings.statusWidgets.right.map(renderWidget)}
								</div>
							)}
						</div>
					</div>
				</div>
			)}
		</m.div>
	);
}

/** The volumes of the preview, before anyone moves them. */
const SAMPLE = 64;
const SAMPLE_APP = { percent: 52, muted: false };

function OverlayPreview({ feature, settings }: { feature: Feature; settings: PreviewSettings }) {
	useTranslation();
	const volume = feature === "volume";
	const [level, setLevel] = useState(volume ? SAMPLE : 78);
	const [muted, setMuted] = useState(false);
	const [mixerOpen, setMixerOpen] = useState(false);
	const [app, setApp] = useState(SAMPLE_APP);
	const look = {
		layout: parseHudLayout(useStored(HUD_LAYOUT_KEY)),
		meter: parseHudMeter(useStored(HUD_METER_KEY)),
		capsuleEdge: parseHudEdge(useStored(HUD_EDGE_KEY))
	};
	const enabled = volume ? settings.volumeOverlayEnabled : settings.brightnessOverlayEnabled;
	const edgeEnabled = volume ? settings.volumeEdgeEnabled : settings.brightnessEdgeEnabled;
	const side = volume ? settings.volumeOverlayPosition : settings.brightnessOverlayPosition;
	if (!enabled)
		return (
			<div className="settings-preview-empty">
				{t(volume ? "preview.volumeOff" : "preview.brightnessOff")}
			</div>
		);
	return (
		<div className={"settings-preview-overlay-frame " + side + (edgeEnabled ? " edge-on" : "")}>
			{volume ? (
				<VolumeHud
					key={side}
					side={side}
					{...look}
					percent={level}
					muted={muted}
					onPercent={(next) => {
						setLevel(next);
						setMuted(false);
					}}
					onToggleMute={() => (level ? setMuted((on) => !on) : setLevel(SAMPLE))}
					mixerOpen={mixerOpen}
					onMixerOpen={setMixerOpen}
					apps={[{ id: 1, name: t("ui.dockExtras.music"), ...app, icon: <Music2 size={16} /> }]}
					note=""
					onAppPercent={(_, percent) => setApp({ percent, muted: false })}
					onAppMute={() => setApp(app.percent ? { ...app, muted: !app.muted } : SAMPLE_APP)}
				/>
			) : (
				<BrightnessHud key={side} side={side} {...look} percent={level} onPercent={setLevel} />
			)}
		</div>
	);
}

const sameScene = (a: FeaturePreviewProps, b: FeaturePreviewProps) =>
	a.tab === b.tab &&
	a.focus === b.focus &&
	DRAWN.every((name) => Object.is(a.settings[name], b.settings[name]));

/** The Island, the Dock or the bars as they look with the current settings. */
export const FeaturePreview = memo(function FeaturePreview({
	tab,
	settings,
	focus
}: FeaturePreviewProps) {
	useTranslation();
	const choices = getFEATURES()[tab] ?? [];
	const [feature, setFeature] = useState(choices[0]?.id);
	const [replay, setReplay] = useState(0);
	const [revealed, setRevealed] = useState(false);
	const [backdrop, setBackdrop] = useState<Backdrop>(
		() => BACKDROPS.find((id) => id === localStorage.getItem(BACKDROP_KEY)) ?? "wallpaper"
	);
	// Without one to read, the stage keeps its own dark one.
	const [wallpaper, setWallpaper] = useState("");
	useEffect(() => {
		invoke<string>("get_wallpaper_color").then(setWallpaper, () => {});
	}, []);

	useEffect(() => {
		if (focus.startsWith(`${tab}:`)) setFeature(ROW_SCENES[focus] ?? choices[0]?.id);
	}, [focus, tab]);

	return (
		<section className="feature-preview" aria-label={t("ui.featurePreview.featurePreview")}>
			<div
				key={`${feature}-${replay}`}
				className={`feature-preview-stage real-${tab}${
					backdrop !== "wallpaper" || wallpaper ? ` on-${backdrop}` : ""
				}`}
				style={{ "--wallpaper": wallpaper } as CSSProperties}
				onMouseEnter={() => setRevealed(true)}
				onMouseLeave={() => setRevealed(false)}
			>
				{tab === "appearance" && settings.cornersEnabled && (
					<>
						<span className="screen-corner top-left" />
						<span className="screen-corner top-right" />
					</>
				)}
				{(tab === "general" || tab === "notch" || tab === "appearance") && (
					<>
						<DeviceArtDefs />
						<NotchPreview
							feature={feature}
							settings={settings}
							runId={replay}
							revealed={revealed}
						/>
					</>
				)}
				{(tab === "appearance" || tab === "dock") && (
					<PreviewDock settings={settings} revealed={revealed} />
				)}
				{tab === "overlays" && <OverlayPreview feature={feature} settings={settings} />}
			</div>
			<div className="feature-preview-bar">
				{choices.length > 1 && (
					<div className="feature-preview-scenes" role="group">
						{choices.map((choice) => (
							<button
								key={choice.id}
								type="button"
								aria-pressed={feature === choice.id}
								onClick={() => setFeature(choice.id)}
							>
								{choice.label}
							</button>
						))}
					</div>
				)}
				<div
					className="feature-preview-backdrops"
					role="radiogroup"
					aria-label={t("settings.plus.view.backdrop")}
				>
					{BACKDROPS.map((id) => (
						<input
							key={id}
							type="radio"
							name="preview-backdrop"
							className={id === "wallpaper" && !wallpaper ? "feature-preview-own" : `on-${id}`}
							style={{ "--wallpaper": wallpaper } as CSSProperties}
							aria-label={t(`settings.plus.view.backdrops.${id}`)}
							title={t(`settings.plus.view.backdrops.${id}`)}
							checked={id === backdrop}
							onChange={() => {
								localStorage.setItem(BACKDROP_KEY, id);
								setBackdrop(id);
							}}
						/>
					))}
				</div>
				<button
					type="button"
					className="feature-preview-replay"
					onClick={() => setReplay((n) => n + 1)}
					aria-label={t("ui.featurePreview.replayPreview")}
					title={t("ui.featurePreview.replayPreview")}
				>
					<RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
				</button>
			</div>
		</section>
	);
}, sameScene);
