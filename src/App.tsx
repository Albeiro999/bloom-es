import { m, AnimatePresence, useAnimation } from "framer-motion";
import {
	Suspense,
	useEffect,
	useLayoutEffect,
	useState,
	useCallback,
	useMemo,
	useRef,
	useSyncExternalStore,
	useContext,
	createContext,
	memo,
	type ComponentProps,
	type CSSProperties
} from "react";
import { listen } from "./tauriEvent";
import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getVersion } from "@tauri-apps/api/app";
import { batteryTooltip, type BatteryDetails } from "./batteryTooltip";
import {
	createRegionSender,
	islandShift,
	measureElements,
	measureLayoutElements,
	MICRO_LINE,
	notchPillBox,
	padRect,
	roundedRows,
	parseIslandOffset,
	parseIslandPosition,
	parseIslandShape,
	SPLIT_GAP,
	TOP_BAR,
	unionRect,
	WIDGET_KINDS,
	wingCorner,
	type RegionRect,
	type WidgetKind
} from "./windowRegion";
import { parseWidgets, pinWidget, saveWidgets, unpinWidget } from "./Widgets.layout";
import { LiveActivityPill } from "./components/LiveActivityPill";
import { useLiveActivities } from "./components/LiveActivityPill.data";
import { createTouchSwipe, watchTouch } from "./touch";
import "./App.css";
import "./styles/morph.css";
import { useOnboardingReveal } from "./hooks/useOnboardingReveal";
import { initTheme } from "./theme";
import { glowColor, parseGlow, reactiveIntensity, type NotchGlow } from "./notchGlow";
import {
	advancePomodoro,
	calendarPanelWidth,
	PHASE_SECONDS,
	POMODORO_ROUNDS,
	timerButtonLabelKey,
	type PomodoroState
} from "./pomodoro";
import {
	PlayIcon,
	PauseIcon,
	SkipBackIcon,
	SkipForwardIcon,
	VolumeLowIcon,
	VolumeHighIcon,
	MusicNoteIcon,
	HeadphonesIcon
} from "./icons";
import { CompactMediaPlayer, SkipButton, SleepRow, TimeLeft } from "./CompactMediaPlayer";
import { loadedAhead } from "./loadedAhead";
import { singleFlight } from "./singleFlight";
import { useBatterySaver } from "./hooks/useBatterySaver";
import { createSwipe, useFlip, useSprings } from "./hooks/useFlip";
import { useKeyboardLayout } from "./hooks/useKeyboardLayout";
import { useNetworkStatus } from "./hooks/useNetworkStatus";
import { useWeather } from "./hooks/useWeather";
import { getBootSettings, subscribeSetting } from "./hooks/settingsBus";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { useWindowMonitorContext } from "./hooks/useWindowMonitorContext";
import {
	DOCK_MONITOR_MODES_KEY,
	NOTCH_MEDIA_ALL_DISPLAYS_KEY,
	NOTCH_MONITOR_MODES_KEY,
	monitorModeOverride,
	parseMonitorModes,
	resolveBehaviorMode,
	serializeMonitorModes,
	setMonitorModeOverride,
	type MonitorModeOverrides
} from "./monitors";
import { isNotchWindowLabel } from "./windowRole";
import {
	t,
	tCount,
	flow,
	resolveLanguage,
	setLocale,
	useTranslation,
	getFormatLocale
} from "./i18n";
import { freshDefaults, loadRegion } from "./regional";
import { saveSettings } from "./saveSettings";
import { FRESH_CONTROL_BUTTONS } from "./settings/types";
import { useTrailingThrottle } from "./hooks/useTrailingThrottle";
import { useMediaSourceIcon } from "./hooks/useMediaSourceIcon";
import { useAnnouncement } from "./hooks/useAnnouncement";
import { useAgentAlerts } from "./hooks/useAgentAlerts";
import { ambient } from "./ambientAudio";
import { dayKey, readGarden, recordFlower } from "./focusGarden";
import { motionReduced } from "./motion";
import { NORMAL_PROFILE_ID, parseProfiles, TRIAL_PROFILE_ID } from "./profiles";
import type { WifiSecurity } from "./qr";
import { effectiveDockMode, NOTICES, noticeAllowed, peekAllowed, type NoticeId } from "./focusMode";
import { DockMenu, type DockMenuItem } from "./components/DockMenu";
import { AgentAlert, AgentLogo } from "./components/AgentAlert";
import { AmbientArt } from "./components/AmbientArt";
import { TransferProgress } from "./components/TransferProgress";
import { applyTransfer, type Transfer, type TransferUpdate } from "./transfers";
import { openUrl } from "@tauri-apps/plugin-opener";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { dragOut } from "./components/ShelfDrag";
import type { WidgetConfig } from "./components/StatusWidgetConfig";
import { EdgeSurface } from "./components/EdgeSurface";
import { CLOCK_FACE_KEY, CLOCK_FACE_WIDTH, parseClockFace } from "./components/ClockFace";
import { MusicVisualizer, parseVisualizer, VISUALIZER_KEY } from "./components/MusicVisualizer";
import { IslandName, NotchClock, useToday } from "./components/NotchClock";
import {
	ElapsedTime,
	TimerDigits,
	TimerDisplay,
	TimerEnd,
	timerClock,
	TimerShare,
	timerShare,
	useEachSecond,
	useTimerSet,
	voiceClock,
	VoiceTime
} from "./components/TimerDisplay";
import { METRICS, pollMetrics, StatusMetricsWidget } from "./components/StatusMetricsWidget";
import { ShelfTypeIcon } from "./components/ShelfTypeIcon";
import { unpackHistory } from "./clipboardHistory";
import {
	pushImage,
	pushText,
	readClips,
	restoreClips,
	textsOf,
	type RichClip
} from "./components/ClipboardPanel.history";
import {
	DOTS,
	heatAt,
	ISLAND_HUD_EVENT,
	ISLAND_HUD_MIXER_EVENT,
	ISLAND_HUD_SHOWN_EVENT,
	meterLevel,
	type IslandHud
} from "./hudLayout";
import {
	isLong,
	oledPixelShift,
	positionNow,
	SKIP_BACK_MS,
	SKIP_FORWARD_MS,
	skipTarget,
	sleepTimer
} from "./mediaPro";
import { deviceArtFor } from "./devices/deviceArtFor";
import { deviceLookFor } from "./devices/deviceLooks";
import type { BudLevel, BudsBattery } from "./devices/connectedDevices";
import type { DisplayMode } from "./components/ControlCenter";
import { MediaSeekBar } from "./components/MediaSeekBar";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { levelBefore, NO_LEVEL_BEFORE, wheelSteps, type LevelBefore } from "./hudSide";
import type { Capture } from "./components/CaptureCard";
import { LyricLine } from "./components/LyricLine";
import { ReminderAlert, RemindersList } from "./components/Reminders";
import { useFlag } from "./hooks/useFlag";
import { useUndoableRemoval } from "./hooks/useUndoableRemoval";
import { UndoBar } from "./components/UndoBar";
import { escapeStep } from "./escape";
import { useNewRelease } from "./hooks/useNewRelease";
import { useReminders } from "./hooks/useReminders";
import { GREETED_KEY, greetingDay } from "./dayGreeting";
import { Calendar, calendarRows, useNextMeeting } from "./components/Calendar";
import { useConnectedDevices } from "./hooks/useConnectedDevices";
import { isWiredAudio, usbArtFor, usbDisplayName, type UsbIdentity } from "./devices/usbArtFor";
import type { DeviceArtKey } from "./devices/art";
import {
	BellRing,
	Play,
	Pause,
	RotateCcw,
	Megaphone,
	Type,
	X,
	ChevronLeft,
	ChevronRight,
	Inbox,
	Zap,
	Search,
	Camera,
	Mic,
	MicOff,
	Phone,
	Moon,
	ArrowBigUpDash,
	BellOff,
	Circle,
	CircleDot,
	Eye,
	EyeOff,
	SlidersHorizontal,
	Sun,
	Volume2,
	VolumeX,
	PanelTop,
	Pin,
	PinOff,
	Settings,
	WifiOff,
	Binary,
	FileArchive,
	Fingerprint,
	Flower2,
	ImageDown,
	Share2
} from "lucide-react";

// The panels, with the weather art and the drawings of the devices, load the first time
// the pointer comes, or when the notch has nothing else to do.
const [Launcher, loadLauncher] = loadedAhead(async () => {
	const { Launcher, warmLauncher } = await import("./components/Launcher");
	requestIdleCallback(warmLauncher);
	return Launcher;
});
const [WeatherPanel, loadWeatherPanel] = loadedAhead(
	async () => (await import("./components/WeatherPanel")).WeatherPanel
);
const [WifiPanel, loadWifiPanel] = loadedAhead(
	async () => (await import("./components/WifiPanel")).WifiPanel
);
const [BluetoothPanel, loadBluetoothPanel] = loadedAhead(
	async () => (await import("./components/BluetoothPanel")).BluetoothPanel
);
const [ConnectedDevicesPanel, loadConnectedDevicesPanel] = loadedAhead(
	async () => (await import("./components/ConnectedDevicesPanel")).ConnectedDevicesPanel
);
const [NotesPanel, loadNotesPanel] = loadedAhead(
	async () => (await import("./components/NotesPanel")).NotesPanel
);
const [ClipboardPanel, loadClipboardPanel] = loadedAhead(
	async () => (await import("./components/ClipboardPanel")).ClipboardPanel
);
const [SystemPanel, loadSystemPanel] = loadedAhead(
	async () => (await import("./components/SystemPanel")).SystemPanel
);
const [ControlCenter, loadControlCenter] = loadedAhead(
	async () => (await import("./components/ControlCenter")).ControlCenter
);
const [AudioOutputs, loadAudioOutputs] = loadedAhead(
	async () => (await import("./components/ControlCenter")).AudioOutputs
);
const [CaptureCard, loadCaptureCard] = loadedAhead(
	async () => (await import("./components/CaptureCard")).CaptureCard
);
const [DayCard, loadDayCard] = loadedAhead(
	async () => (await import("./components/DayCard")).DayCard
);
const [DeviceArt, loadDeviceArt] = loadedAhead(
	async () => (await import("./devices/DeviceArt")).DeviceArt
);
const [DeviceArtDefs, loadDeviceArtDefs] = loadedAhead(
	async () => (await import("./devices/DeviceArt")).DeviceArtDefs
);
const [QrModal, loadQrModal] = loadedAhead(
	async () => (await import("./components/QrModal")).QrModal
);
// These load only for whoever turned them on.
const [MirrorNotch, loadMirrorNotch] = loadedAhead(
	async () => (await import("./components/MirrorNotch")).MirrorNotch
);
const [AmbientSound, loadAmbientSound] = loadedAhead(
	async () => (await import("./components/AmbientSound")).AmbientSound
);
const [Teleprompter, loadTeleprompter] = loadedAhead(
	async () => (await import("./components/Teleprompter")).Teleprompter
);
const [FocusGarden, loadFocusGarden] = loadedAhead(
	async () => (await import("./components/FocusGarden")).FocusGarden
);
const [GrowingFlower, loadGrowingFlower] = loadedAhead(
	async () => (await import("./components/FocusGarden")).GrowingFlower
);
const [VoiceRecorder, loadVoiceRecorder] = loadedAhead(
	async () => (await import("./components/VoiceRecorder")).VoiceRecorder
);
// These, for whoever presses their button.
const [QuickLookModal] = loadedAhead(
	async () => (await import("./components/QuickLookModal")).QuickLookModal
);
const [AnnotateCaptureModal] = loadedAhead(
	async () => (await import("./components/AnnotateCaptureModal")).AnnotateCaptureModal
);
/** What comes out by itself. */
const loadCards = () =>
	Promise.all([loadCaptureCard(), loadDayCard(), loadDeviceArt(), loadDeviceArtDefs()]);
/** What opens with a click. */
const loadPanels = () =>
	Promise.all([
		loadWifiPanel(),
		loadBluetoothPanel(),
		loadConnectedDevicesPanel(),
		loadNotesPanel(),
		loadClipboardPanel(),
		loadSystemPanel(),
		loadControlCenter(),
		loadAudioOutputs(),
		loadWeatherPanel(),
		loadQrModal()
	]);

/**
 * The notch has two kinds of content:
 * - Panels are tools the user chooses. A click opens the last-used panel by
 *   default, or a selected fixed panel when panel memory is turned off.
 * - Live activities (music, a set timer, a filled shelf) show a compact form in
 *   the pill or a bubble beside it, and opening one shows its own view, which
 *   stands alone (no panel arrows) and is never remembered as the last panel.
 *   Dragging files onto the notch also opens the shelf. Wheel/swipe switches
 *   between tool panels, including when a live activity occupies the pill.
 */
type NotchPanel =
	| "calendar"
	| "command-center"
	| "weather"
	| "devices"
	| "system"
	| "notes"
	| "clipboard"
	| "mirror"
	| "ambient"
	| "prompter"
	| "voice";
const NOTCH_PANELS: readonly NotchPanel[] = [
	"calendar",
	"command-center",
	"weather",
	"system",
	"devices",
	"notes",
	"clipboard",
	"mirror",
	"ambient",
	"prompter",
	"voice"
];
const panelName = (id: NotchPanel) =>
	id === "voice"
		? t("surfaces4c.voice.title")
		: t(
				id === "mirror" || id === "ambient" || id === "prompter"
					? `wire3c.island.tabs.${id}`
					: `notch.tabs.${id}`
			);
const asNotchPanel = (value: unknown): NotchPanel | null =>
	NOTCH_PANELS.includes(value as NotchPanel) ? (value as NotchPanel) : null;

/** Every panel; the calendar with something beside it takes 480. */
const PANEL_WIDTH = 380;
/** The lower corners of the open Island, and of the closed one. */
const OPEN_RADIUS = 24;
const CLOSED_RADIUS = 18;
/** Of the curves beside it, where it meets the edge (EdgeSurface.css). */
const FLARE = 13;
const COMMAND_CENTER_HEIGHT = 288;
/** The row with the name of every panel, at the foot of the open one. */
const PANEL_TABS_HEIGHT = 30;
/** With two, the arrows are enough. */
const PANEL_TABS_FROM = 3;
const WEATHER_HEIGHT = 274;
const SEARCH_WIDTH = 520;
const SEARCH_MIN_HEIGHT = 56;
const REMINDER_CARD = { width: 360, height: 92 };
const CAPTURE_CARD = { width: 424, height: 116 };
const DAY_CARD = { width: 372, height: 88 };
const DAY_REMINDERS_CARD = { width: 372, height: 108 };
// How long a new screenshot stays in the pill, unless the pointer is on it.
const CAPTURE_CARD_MS = 6000;
const DAY_CARD_MS = 9000;
const SYSTEM_PANEL_HEIGHT = 236;
const TOOL_PANEL_HEIGHT = 250;
/** Three rows of sounds, and the switch of the timer under them. */
const AMBIENT_HEIGHT = 278;
// The Connected devices panel grows with its list between these heights;
// the maximum is the size the panel had before it grew to fit.
const DEVICES_MIN_HEIGHT = 150;
const DEVICES_MAX_HEIGHT = 300;
const NOTES_HEIGHT = 190;
const CLIPBOARD_HEIGHT = 220;
const VOICE_HEIGHT = 190;
/** The two that fill the whole Island. The window is 420 px high. */
const LOOK_SIZE = { width: 640, height: 392 };
const ANNOTATE_SIZE = { width: 700, height: 392 };
const APP_NOTICE_CARD = { width: 360, height: 60 };
const APP_NOTICE_MS = 6000;
/** A level changed with the keys, for `island-unified`. */
const HUD_MS = 1500;
/** With nothing happening for this long, the closed Island is dimmed on an OLED screen. */
const IDLE_MS = 60_000;
/** The Island opened by a shake of the pointer waits this long for the files. */
const SHAKE_PEEK_MS = 3000;
// The expanded agent live activity grows by its fixed rows, not a panel size.
const AGENT_SESSIONS_MIN_WIDTH = 400;
const AGENT_SESSION_ROW_HEIGHT = 42;
const AGENT_SESSIONS_MAX_ROWS = 4;
const AGENT_SESSIONS_CHROME = 11;

// Pomodoro timer limit.
const MAX_TIMER_SECONDS = 180 * 60;

// Accept both mm:ss and compact digits ("130" -> 1:30).
interface PrivacyUse {
	mic: string[];
	camera: string[];
}
const NO_PRIVACY_USE: PrivacyUse = { mic: [], camera: [] };

/** The volume or the brightness, 0 to 100, and what its icon brings back from 0. */
interface Level {
	now: number;
	before: LevelBefore;
}
const noteLevel = (level: Level, to: number) => {
	level.before = levelBefore(level.before, level.now, to, performance.now());
	level.now = to;
};

const HIDDEN_UNTIL_KEY = "bloom-notch-hidden-until";
const HIDE_MS = 60 * 60 * 1000;
/** Travel, in px, before the wheel takes the volume: two fingers resting on a touchpad are not a wheel. */
const WHEEL_START = 80;
const NO_CLIPS: RichClip[] = [];

const saveSetting = (key: string, value: string) => {
	localStorage.setItem(key, value);
	invoke("save_setting", { key, value }).catch(console.error);
};

const timerDigitsToSeconds = (value: string): number | null => {
	if (!/^\d{1,5}$/.test(value) && !/^\d{1,3}:\d{1,2}$/.test(value)) return null;
	const [minutes, seconds] = value.includes(":")
		? value.split(":")
		: [value.slice(0, -2) || "0", value.slice(-2)];
	const secs = Number(seconds);
	const total = Number(minutes) * 60 + secs;
	return secs < 60 && total > 0 && total <= MAX_TIMER_SECONDS ? total : null;
};

const timerSecondsToDigits = (seconds: number): string => {
	const mins = Math.floor(seconds / 60);
	const secs = seconds % 60;
	return `${mins}${secs.toString().padStart(2, "0")}`.replace(/^0+(?=\d)/, "");
};

const formatTimerDigits = (digits: string): string => {
	digits = digits.replace(/\D/g, "");
	if (!digits) return "0:00";
	const secs = digits.slice(-2).padStart(2, "0");
	const mins = parseInt(digits.slice(0, -2) || "0", 10);
	return `${mins}:${secs}`;
};

// Completion chime for the Pomodoro timer. Synthesized with the Web Audio API
// so no audio asset is needed; created on the Start click so the webview's
// autoplay policy lets it play when the timer ends.
let timerChimeCtx: AudioContext | null = null;

const getTimerChimeCtx = (): AudioContext | null => {
	try {
		if (!timerChimeCtx) timerChimeCtx = new AudioContext();
		if (timerChimeCtx.state === "suspended") timerChimeCtx.resume().catch(() => {});
		return timerChimeCtx;
	} catch {
		return null;
	}
};

const playTimerChime = () => {
	const ctx = getTimerChimeCtx();
	if (!ctx) return;
	const start = ctx.currentTime + 0.02;
	const master = ctx.createGain();
	master.gain.value = 0.45;
	master.connect(ctx.destination);

	// Soft rising bell arpeggio (A5–C#6–E6) with a quiet octave harmonic.
	const notes = [
		{ freq: 880.0, at: 0 },
		{ freq: 1108.73, at: 0.18 },
		{ freq: 1318.51, at: 0.36 }
	];
	notes.forEach(({ freq, at }) => {
		const osc = ctx.createOscillator();
		const harmonic = ctx.createOscillator();
		const gain = ctx.createGain();
		const harmonicGain = ctx.createGain();
		osc.type = "sine";
		osc.frequency.value = freq;
		harmonic.type = "sine";
		harmonic.frequency.value = freq * 2.01;
		harmonicGain.gain.value = 0.12;
		gain.gain.setValueAtTime(0.0001, start + at);
		gain.gain.exponentialRampToValueAtTime(0.32, start + at + 0.02);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + at + 1.4);
		osc.connect(gain);
		harmonic.connect(harmonicGain);
		harmonicGain.connect(gain);
		gain.connect(master);
		osc.start(start + at);
		harmonic.start(start + at);
		osc.stop(start + at + 1.5);
		harmonic.stop(start + at + 1.5);
	});
};

// Simple SVG icons
/** Something is using the microphone or the camera: which one, not only by its color. */
function PrivacyIcon({ kind }: { kind: "camera" | "mic" }) {
	const Icon = kind === "camera" ? Camera : Mic;
	return (
		<Icon className={`privacy-dot is-${kind}`} size={11} strokeWidth={2.6} aria-hidden="true" />
	);
}

function BatteryIcon({
	charging,
	level,
	threshold = 20
}: {
	charging: boolean;
	level: number;
	threshold?: number;
}) {
	const percentage = Math.min(Math.max(level, 0), 100);

	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				position: "relative",
				height: "14px",
				justifyContent: "center"
			}}
		>
			<svg width="20" height="10" viewBox="0 0 20 10" fill="none">
				{/* Battery Shell - Centered at 9px within 20px width, ignoring the tip's offset */}
				<rect
					x="2"
					y="0.75"
					width="14"
					height="8.5"
					rx="2.4"
					stroke="currentColor"
					strokeOpacity={0.35}
					strokeWidth="1.1"
				/>
				{/* Battery Tip */}
				<path
					d="M17.5 3.5V6.5"
					stroke="currentColor"
					strokeOpacity={0.35}
					strokeWidth="1.2"
					strokeLinecap="round"
				/>
				{/* Fill */}
				<rect
					x="3.8"
					y="2.5"
					width={Math.max(0.5, (percentage / 100) * 10.4)}
					height="5"
					rx="1"
					fill={charging ? "#32D74B" : percentage <= threshold ? "#FF453A" : "white"}
				/>
				{/* Low: a mark as well as the red */}
				{!charging && percentage <= threshold && (
					<path
						d="M10.5 2.4V5.3M10.5 7.2V7.3"
						stroke="currentColor"
						strokeWidth="1.3"
						strokeLinecap="round"
					/>
				)}
			</svg>
			{/* Charging Bolt - Centered on the battery body */}
			{charging && (
				<div
					style={{
						position: "absolute",
						top: "50%",
						left: "9px",
						transform: "translate(-50%, -50%)",
						color: "white",
						filter: "drop-shadow(0px 0px 1.5px rgba(0,0,0,0.8))"
					}}
				>
					<svg width="7" height="10" viewBox="0 0 8 12" fill="currentColor">
						<path d="M4.5 0L0 7H3.5L2.5 12L8 5H4.5L5.5 0H4.5Z" />
					</svg>
				</div>
			)}
		</div>
	);
}

function TomatoIcon() {
	return (
		<svg
			width="17"
			height="17"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M12 8.2C10.3 6.9 4 7 4 14c0 4.2 3.4 7 8 7s8-2.8 8-7c0-7-6.3-7.1-8-5.8Z" />
			<path d="M8 5.2c1.9-.5 3.2.7 4 3 .8-2.3 2.1-3.5 4-3M12 8.2V3" />
		</svg>
	);
}

function GreenDownArrowIcon() {
	return (
		<div
			style={{
				display: "inline-flex",
				alignItems: "center",
				justifyContent: "center",
				width: "18px",
				height: "18px",
				borderRadius: "50%",
				background: "rgba(50, 215, 75, 0.15)",
				border: "1px solid rgba(50, 215, 75, 0.35)",
				boxShadow: "0 0 8px rgba(50, 215, 75, 0.25)",
				flexShrink: 0,
				verticalAlign: "middle"
			}}
		>
			<svg
				width="10"
				height="10"
				viewBox="0 0 24 24"
				fill="none"
				stroke="#32D74B"
				strokeWidth="3"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<line x1="12" y1="4" x2="12" y2="16"></line>
				<polyline points="18 10 12 16 6 10"></polyline>
				<line x1="6" y1="20" x2="18" y2="20"></line>
			</svg>
		</div>
	);
}

/** Where the card of a status widget goes: around the pill, or inwards under the bar. */
type StatusTooltipSide = "below" | "left" | "right" | "under-left" | "under-right";

/** What the rim tells: a part of it is lit in the accent. */
type RimShare =
	| { of: "timer"; total: number }
	| { of: "media"; media: MediaInfo }
	| { of: "fixed"; share: number }
	| null;

/** The glass of the Island. What the rim counts is only drawn again here. */
function IslandSurface({
	share,
	...surface
}: { share: RimShare } & Omit<ComponentProps<typeof EdgeSurface>, "edge" | "progress">) {
	const media = share?.of === "media" ? share.media : null;
	const total = share?.of === "timer" ? share.total : 0;
	const left = useSyncExternalStore(timerClock.watch, () => (total ? timerClock.get() : 0));
	useEachSecond(media?.is_playing ?? false);
	const progress = !share
		? null
		: share.of === "fixed"
			? share.share
			: media
				? positionNow(media) / media.duration_ms!
				: timerShare(left, total);
	return <EdgeSurface edge="top" progress={progress} {...surface} />;
}

/** The volume or the brightness in the pill, instead of the card at the side. */
function HudRow({
	hud: { hud, percent, muted, meter, from },
	onMixer
}: {
	hud: IslandHud;
	onMixer: () => void;
}) {
	const level = Math.round(muted ? 0 : percent);
	const shown = meterLevel(meter, "row", level);
	const Icon = hud === "brightness" ? Sun : level === 0 ? VolumeX : Volume2;
	return (
		<>
			<Icon size={14} strokeWidth={2.2} aria-hidden="true" />
			<span
				className="island-hud-track"
				data-meter={meter}
				style={
					{
						"--pieces": meter === "dot-matrix" ? DOTS.row : 16,
						"--level": `${shown}%`,
						"--heat": meter === "thermal" ? heatAt(level) : undefined
					} as CSSProperties
				}
			/>
			<span className="island-hud-number" aria-hidden="true">
				{level}
			</span>
			<span className="sr-only">
				{muted ? t("island5c.hud.muted") : t(`island5c.hud.${hud}`, { percent: level })}
			</span>
			{hud === "volume" && (
				<button
					type="button"
					aria-label={t("island5c.hud.mixer")}
					title={t("island5c.hud.mixer")}
					onClick={(e) => {
						e.stopPropagation();
						void emitTo(from, ISLAND_HUD_MIXER_EVENT).catch(console.error);
						onMixer();
					}}
				>
					<SlidersHorizontal size={13} strokeWidth={2.2} />
				</button>
			)}
		</>
	);
}

/** A notification of another program: gone with the card, it is not kept anywhere. */
interface AppNotification {
	id: number;
	app_name: string;
	aumid: string;
	title: string;
	body: string;
}

function AppNoticeCard({ notice, onClose }: { notice: AppNotification; onClose: () => void }) {
	useTranslation();
	const icon = useMediaSourceIcon(notice.aumid);
	const app = { app: notice.app_name };
	return (
		<section className="app-notice" aria-label={t("island5c.appNotice.title", app)}>
			<button
				type="button"
				className="app-notice-main"
				title={t("island5c.appNotice.open", app)}
				onClick={() => {
					onClose();
					if (notice.aumid)
						invoke("open_app", { appName: `shell:AppsFolder\\${notice.aumid}` }).catch(
							console.error
						);
				}}
			>
				{icon ? <img src={icon} alt="" draggable={false} /> : <BellRing size={18} />}
				<span className="app-notice-text" role="status">
					<strong>{notice.title || notice.app_name}</strong>
					<span>{notice.body || notice.app_name}</span>
				</span>
			</button>
			<button
				type="button"
				className="app-notice-close"
				aria-label={t("island5c.appNotice.close")}
				title={t("island5c.appNotice.close")}
				onClick={onClose}
			>
				<X size={13} strokeWidth={2.4} />
			</button>
		</section>
	);
}

/** Who has the microphone, as `call-status-changed` tells it. */
interface CallStatus {
	active: boolean;
	app_name: string;
	started_at_ms: number;
	/** The PC's microphone, for every program. */
	muted: boolean;
}

const BACKDROPS = ["acrylic", "mica", "mica-alt"] as const;

interface VisualizerProps {
	isPlaying: boolean;
	bars?: number;
	height?: number;
}

/** The cover of what plays, for the visualizers that draw it. */
const ArtworkContext = createContext<string | undefined>(undefined);

/** What moves with the music: the one chosen in Settings, or the five bars. */
export const Visualizer = memo(function Visualizer(props: VisualizerProps) {
	const variant = useChoice(VISUALIZER_KEY, parseVisualizer);
	const artwork = useContext(ArtworkContext);
	if (!variant) return <VisualizerBars {...props} />;
	return (
		<MusicVisualizer
			variant={variant}
			isPlaying={props.isPlaying}
			height={props.height}
			artwork={artwork}
		/>
	);
});

// Bars that follow the music. The levels go straight to the elements: at 30 a
// second, React has no part in it.
const VisualizerBars = memo(function VisualizerBars({
	isPlaying,
	bars = 5,
	height = 20
}: VisualizerProps) {
	const root = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!isPlaying) return;
		const elements = Array.from(root.current?.children ?? []) as HTMLElement[];
		const draw = (levels: number[]) =>
			elements.forEach((bar, i) => {
				bar.style.transform = `scaleY(${Math.max(0.2, levels[i] ?? 0.18)})`;
			});
		draw([]);
		const unlisten = listen<{ frequencies: number[] }>("audio-visualization", (event) =>
			draw(event.payload.frequencies)
		);
		return () => {
			unlisten.then((fn) => fn());
			for (const bar of elements) bar.style.transform = "";
		};
	}, [isPlaying, bars]);

	return (
		<div
			ref={root}
			className={`visualizer-horizontal${isPlaying ? " is-playing" : ""}`}
			style={{ height: `${height}px`, width: `${bars * 6}px` }}
		>
			{Array.from({ length: bars }, (_, i) => (
				<div key={i} className="bar-horizontal" />
			))}
		</div>
	);
});

interface MediaInfo {
	title: string;
	artist: string;
	is_playing: boolean;
	has_media: boolean;
	artwork?: string[];
	/** AppUserModelID of the app playing media, for the album-art fallback. */
	source_app?: string | null;
	/** Which of `players` this is. */
	player?: string | null;
	/** Every player with something to show. */
	players?: string[];
	position_ms?: number;
	duration_ms?: number;
	seek_enabled?: boolean;
	position_updated_at?: number;
}

const NO_MEDIA_INFO: MediaInfo = {
	title: "",
	artist: "",
	is_playing: false,
	has_media: false,
	artwork: undefined,
	source_app: null,
	position_ms: 0,
	duration_ms: 0,
	seek_enabled: false,
	position_updated_at: 0
};

interface WifiStatus {
	enabled: boolean;
	connected: boolean;
	ssid: string | null;
}

// A shelf file's preview from the backend: a picture when one can be made,
// else the opening text of a document or text file, and whether it's a folder
// (for the placeholder icon).
interface ShelfPreview {
	thumb: string | null;
	text: string | null;
	folder: boolean;
}

interface ShelfItem {
	id: string;
	type: "file" | "text";
	name: string;
	path?: string;
	text?: string;
	timestamp: number;
}

type BloomMode =
	| "music"
	| "calendar"
	| "command-center"
	| "announcement"
	| "status"
	| "shelf"
	| "wifi"
	| "bluetooth"
	| "devices"
	| "system"
	| "notes"
	| "clipboard"
	| "weather"
	| "mirror"
	| "ambient"
	| "prompter"
	| "voice"
	| "look"
	| "annotate"
	| "qr"
	| "search"
	| "device";

/** What the QR panel shows, and the panel it goes back to. */
interface QrRequest {
	text?: string;
	wifi?: { ssid: string; security?: WifiSecurity };
	back?: "clipboard" | "wifi";
}

/** A line in the collapsed pill: `bloom notify`, or a change of profile. */
interface IslandNotice {
	id: number;
	title: string;
	body?: string | null;
	/** It stays longer under the pointer. */
	ms: number;
	undo?: () => void;
}

/** The song in the collapsed pill: its cover, also its title for a while, or its lyrics. */
type ClosedMedia = "cover" | "title" | "lyrics";
const asClosedMedia = (value: unknown): ClosedMedia =>
	value === "title" || value === "lyrics" ? value : "cover";
const CLOSED_TITLE_MS = 4000;

const ACTIVE_PROFILE_KEY = "bloom-profile-active";
const savedSetting = (key: string): string | null => {
	const value = getBootSettings()?.[key];
	return value == null ? null : String(value);
};
const savedProfiles = () => parseProfiles(savedSetting("bloom-profiles"));

const SHELF_IMAGE = /\.(?:png|jpe?g|webp)$/i;

// A device that just connected or disconnected, shown briefly in the pill.
interface DeviceAlert {
	// The device's id, so a later battery report can find its alert.
	id: string;
	art: DeviceArtKey;
	name: string;
	connected: boolean;
	battery: number | null;
	// Each bud's and the case's battery, for earbuds that report them.
	buds?: BudsBattery | null;
	// A USB device, which has no list to open when the alert is clicked.
	usb?: boolean;
	// Changes on every alert, so the drawing replays its animation.
	runId: number;
}

// As sent by the backend's `bluetooth-connection` event.
interface BluetoothConnection {
	id: string;
	name: string;
	kind: string;
	form: string | null;
	connected: boolean;
	battery: number | null;
}

/** A USB device plugged in or removed, from the backend's `usb-connection`. */
interface UsbConnection extends UsbIdentity {
	/** The device's container id. */
	id: string;
	connected: boolean;
}

// What a device alert says: wired and USB devices are plugged in, cards
// inserted, everything else connected.
const PLUGGED_ART = new Set<DeviceArtKey>([
	"headphones-wired",
	"earbuds-usbc",
	"earbuds-jack",
	"flash-drive",
	"ssd",
	"hub",
	"webcam",
	"microphone"
]);
function deviceAlertStatus(art: DeviceArtKey, connected: boolean, wired = false): string {
	if (art === "sd-card") return connected ? t("ui.app.inserted") : t("ui.app.removed");
	// A wired device is plugged in whatever it was picked to look like.
	if (wired || PLUGGED_ART.has(art))
		return connected ? t("ui.featurePreview.pluggedIn") : t("ui.app.unplugged");
	return connected ? t("notch.commandCenter.connected") : t("ui.app.disconnected");
}

// How long a device alert stays in the pill.
const DEVICE_ALERT_MS = { connected: 4200, disconnected: 2600 };
// How many alerts for other devices can wait behind the one showing.
const DEVICE_ALERT_QUEUE = 3;

/** A small ring showing a device's battery, with the level in the middle. */
function DeviceBatteryRing({ level, charging = false }: { level: number; charging?: boolean }) {
	const r = 10.5;
	const circumference = 2 * Math.PI * r;
	const low = level <= 20 && !charging;
	return (
		<div
			className={`device-alert-battery${low ? " low" : ""}${charging ? " charging" : ""}`}
			title={charging ? t("battery.chargingPercent", { level }) : `${level}%`}
		>
			<svg viewBox="0 0 28 28" width="28" height="28">
				<circle cx="14" cy="14" r={r} className="track" />
				<circle
					cx="14"
					cy="14"
					r={r}
					className="level"
					strokeDasharray={`${(circumference * level) / 100} ${circumference}`}
					transform="rotate(-90 14 14)"
				/>
			</svg>
			<span>{level}</span>
		</div>
	);
}

// Each bud's and the case's battery, for earbuds that report them: a ring
// per part with its label underneath. Parts with no reading are left out.
function DeviceBudsBattery({ buds }: { buds: BudsBattery }) {
	const parts: [string, string, BudLevel][] = [];
	if (buds.left) parts.push(["left", t("ui.app.budLeft"), buds.left]);
	if (buds.right) parts.push(["right", t("ui.app.budRight"), buds.right]);
	if (buds.case) parts.push(["case", t("ui.app.case"), buds.case]);
	return (
		<div className="device-alert-buds">
			{parts.map(([key, label, part]) => (
				<div key={key} className="device-alert-bud">
					<DeviceBatteryRing level={part.level} charging={part.charging} />
					<span className="device-alert-bud-label">
						{label}
						{part.charging && <Zap className="device-alert-bud-charging" />}
					</span>
				</div>
			))}
		</div>
	);
}

// The shelf is a short-lived stash: one row, newest first, oldest evicted.
const SHELF_MAX_ITEMS = 10;

const MARQUEE_SPEED = 30; // px/s — constant for all titles
const MARQUEE_MIN_DURATION = 5; // floor so short titles don't flicker

const TitleMarquee = ({ title }: { title: string }) => {
	const textRef = useRef<HTMLSpanElement>(null);
	const containerRef = useRef<HTMLSpanElement>(null);
	const [isOverflowing, setIsOverflowing] = useState(false);
	const [scrollDistance, setScrollDistance] = useState(0);
	const [scrollDuration, setScrollDuration] = useState(8);

	useEffect(() => {
		const check = () => {
			if (textRef.current && containerRef.current) {
				const textWidth = textRef.current.scrollWidth;
				const containerWidth = containerRef.current.clientWidth;
				const overflow = textWidth > containerWidth;
				setIsOverflowing(overflow);
				if (overflow) {
					const distance = textWidth - containerWidth;
					setScrollDistance(distance);
					setScrollDuration(Math.max(distance / MARQUEE_SPEED, MARQUEE_MIN_DURATION));
				}
			}
		};
		check();
		const observer = new ResizeObserver(check);
		if (containerRef.current) observer.observe(containerRef.current);
		return () => observer.disconnect();
	}, [title]);

	return (
		<span
			ref={containerRef}
			className="premium-title-wrap"
			style={{ width: "100%", overflow: "hidden" }}
		>
			<span
				// Another song passes from the start.
				key={title}
				ref={textRef}
				className={`premium-title ${isOverflowing ? "marquee" : ""}`}
				style={
					{
						"--scroll-distance": isOverflowing ? `-${scrollDistance}px` : undefined,
						"--scroll-duration": `${scrollDuration}s`
					} as React.CSSProperties
				}
			>
				{title}
			</span>
		</span>
	);
};

/**
 * Reveals a floating bubble only once the window region that includes it has
 * been applied. Regions travel over async IPC, so a bubble that animates in
 * immediately is clipped by the old region for the first frames. While hidden
 * it stays at its initial pose in the DOM, so the region measured on that
 * render already covers its settled box.
 */
function useRegionGatedReveal(
	visible: boolean,
	appliedRegionSeq: number,
	latestRegionSeq: { current: number }
): boolean {
	const [armed, setArmed] = useState(false);
	useEffect(() => {
		if (!visible) {
			if (armed) setArmed(false);
			return;
		}
		if (!armed && appliedRegionSeq >= latestRegionSeq.current) setArmed(true);
	}, [visible, armed, appliedRegionSeq, latestRegionSeq]);
	return visible && armed;
}

/** A setting that is not on or off, kept in step with the Settings window. `parse` gives
 * the default to what is missing or is not valid. */
function useChoice<T extends string | number | null>(key: string, parse: (raw: unknown) => T): T {
	const [value, setValue] = useState(() => parse(localStorage.getItem(key)));
	useSettingsSync({
		[key]: { set: (raw: unknown) => setValue(parse(raw)), defaultValue: null, raw: true }
	});
	return value;
}

const textOrNull = (raw: unknown) => (typeof raw === "string" ? raw : null);

/** Today's, in the other pill of the two. */
function ShortDate() {
	const today = new Date(useToday());
	return today.toLocaleDateString(getFormatLocale(), { day: "numeric", month: "short" });
}

/** What an Island that floats leaves above it (`FLOATING_MARGIN` in geometry.rs). */
const FLOATING_GAP = 8;
/** What there has to be beside the pill: its flares and its shadow. */
const BESIDE = 24;
/** And with the bubbles of the shelf and of the agents, or with the one of the music. */
const BUBBLES_LEFT = 128;
const BUBBLE_RIGHT = 66;
/** What each bubble takes, with its gap. */
const MUSIC_SLOT = 38;
const COUNT_SLOT = 54;
/** What goes beside the pill of `split-pill`. */
const SATELLITE_WIDTH = 72;
/** The buttons of a maximized window, which is under the bar of `top-bar`. */
const WINDOW_BUTTONS = 164;
/** How long what the bar opened waits for the pointer to get there. */
const BAR_LEAVE_MS = 900;
/** How long the Island stays when a finger calls it from the edge. */
const TOUCH_REVEAL_MS = 3000;

function App() {
	useTranslation();
	const monitorContext = useWindowMonitorContext();
	const isPrimaryNotch = monitorContext ? monitorContext.is_primary : true;
	const monitorId = monitorContext?.monitor.id ?? null;
	const [mediaAllDisplays, setMediaAllDisplays] = useState(
		() => localStorage.getItem(NOTCH_MEDIA_ALL_DISPLAYS_KEY) !== "false"
	);

	useEffect(() => {
		return initTheme();
	}, []);

	const [isHovered, setIsHovered] = useState(false);
	// Expanded into a panel by a click. Hover alone only peeks.
	const [isOpen, setIsOpen] = useState(false);
	const isOpenRef = useRef(false);
	isOpenRef.current = isOpen;
	const [isReady, setIsReady] = useState(false);
	const [scale, setScale] = useState(() =>
		parseFloat(localStorage.getItem("bloom-scale") || "1.0")
	);
	const [timeFormat24h, setTimeFormat24h] = useState(
		() => localStorage.getItem("bloom-time-format-24h") === "true"
	);

	// The theme in the light of the hour and of the weather (off by default).
	const circadian = useFlag("bloom-circadian-enabled");
	const weatherTinted = useFlag("bloom-weather-tint-enabled");
	useEffect(() => {
		if (!circadian && !weatherTinted) return;
		let stop: (() => void) | undefined;
		let wanted = true;
		import("./circadian").then(
			({ followTheSun }) => {
				if (wanted) stop = followTheSun({ sun: circadian, weather: weatherTinted });
			},
			(error) => console.error("Could not follow the sun:", error)
		);
		return () => {
			wanted = false;
			stop?.();
		};
	}, [circadian, weatherTinted]);

	const [batteryLevel, setBatteryLevel] = useState(100);
	const [isCharging, setIsCharging] = useState(false);
	// Fetched when the pointer reaches the battery widget, for its tooltip.
	const [batteryDetails, setBatteryDetails] = useState<BatteryDetails | null>(null);
	// The status widget whose tooltip is open, the side of the pill it hangs
	// from, and the distance from the widget to just past that edge.
	const [statusTooltip, setStatusTooltip] = useState<{
		id: string;
		side: StatusTooltipSide;
		offset: number;
	} | null>(null);
	const statusTooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	// Width the hovered status strip needs so neither side runs into the clock.
	const [statusFitWidth, setStatusFitWidth] = useState(0);
	const measureStatusFit = useRef(() => {});
	const statusFitObserver = useMemo(() => new ResizeObserver(() => measureStatusFit.current()), []);
	const [showPowerPulse, setShowPowerPulse] = useState(false);
	const [showLowBatteryPulse, setShowLowBatteryPulse] = useState(false);
	const [lowBatteryThreshold, setLowBatteryThreshold] = useState(() =>
		parseInt(localStorage.getItem("bloom-low-battery-threshold") || "20")
	);
	const prevChargingRef = useRef<boolean | null>(null);
	const powerPulseTimeoutRef = useRef<any>(null);
	const lowBatteryPulseShownRef = useRef<boolean>(false);

	const [eventPeek, setEventPeek] = useState(false);
	const eventPeekTimeoutRef = useRef<any>(null);
	// Focus mode: Bloom's own notices stay quiet (see src/focusMode.ts).
	const [focusMode, setFocusMode] = useState(
		() => localStorage.getItem("bloom-focus-mode") === "true"
	);
	// Turned off, it says nothing either. It still comes out for the search, a reminder,
	// the timer or the keyboard (Win+B), and leaves as one that hides by itself.
	const [notchMode, setNotchMode] = useState(() => {
		const raw = localStorage.getItem("bloom-notch-mode") || "fixed";
		if (raw === "auto-hide") return "smart";
		return raw;
	});
	const [notchMonitorModes, setNotchMonitorModes] = useState<MonitorModeOverrides>(() =>
		parseMonitorModes(localStorage.getItem(NOTCH_MONITOR_MODES_KEY))
	);
	const turnedOff = notchMode === "off" && !monitorModeOverride(notchMonitorModes, monitorId);
	const turnedOffRef = useRef(turnedOff);
	turnedOffRef.current = turnedOff;
	const quiet = focusMode || turnedOff;
	const focusModeRef = useRef(quiet);
	focusModeRef.current = quiet;
	const [showFocusPulse, setShowFocusPulse] = useState(false);
	const focusWasOn = useRef<boolean | null>(null);
	const [transfersEnabled, setTransfersEnabled] = useState(
		() => localStorage.getItem("bloom-notch-transfers-enabled") === "true"
	);
	const triggerEventPeek = useCallback((duration = 3000, force = false) => {
		if (!peekAllowed(focusModeRef.current, force)) return;
		setEventPeek(true);
		if (eventPeekTimeoutRef.current) clearTimeout(eventPeekTimeoutRef.current);
		eventPeekTimeoutRef.current = setTimeout(() => setEventPeek(false), duration);
	}, []);

	// Its menu can put it away for an hour: until then it is as hidden as it can be.
	const [hiddenUntil, setHiddenUntil] = useState(
		() => Number(localStorage.getItem(HIDDEN_UNTIL_KEY)) || 0
	);
	const [putAway, setPutAway] = useState(() => hiddenUntil > Date.now());
	useEffect(() => {
		const left = hiddenUntil - Date.now();
		setPutAway(left > 0);
		if (left <= 0) return;
		const timer = setTimeout(() => setPutAway(false), Math.min(left, HIDE_MS));
		return () => clearTimeout(timer);
	}, [hiddenUntil]);
	const effectiveNotchMode =
		putAway || turnedOff ? "peek" : resolveBehaviorMode(notchMode, notchMonitorModes, monitorId);

	useEffect(() => {
		if (isReady && prevChargingRef.current !== null && prevChargingRef.current !== isCharging) {
			if (noticeAllowed("charger", focusModeRef.current)) {
				setShowPowerPulse(true);
				if (effectiveNotchMode === "peek") triggerEventPeek(4000);
				if (powerPulseTimeoutRef.current) clearTimeout(powerPulseTimeoutRef.current);
				powerPulseTimeoutRef.current = setTimeout(() => {
					setShowPowerPulse(false);
				}, 4000);
			}
		}
		prevChargingRef.current = isCharging;
	}, [isCharging, isReady, effectiveNotchMode, triggerEventPeek]);

	const hasBattery = batteryDetails ? (batteryDetails.has_battery ?? batteryDetails.present) : true;

	useEffect(() => {
		// Trigger pulse when dropping below threshold while discharging
		if (
			isReady &&
			hasBattery &&
			batteryLevel <= lowBatteryThreshold &&
			!isCharging &&
			!lowBatteryPulseShownRef.current
		) {
			// Focus mode swallows the notice: it counts as shown, so it doesn't
			// pulse later when the mode is turned off.
			if (noticeAllowed("lowBattery", focusModeRef.current)) {
				setShowLowBatteryPulse(true);
				if (effectiveNotchMode === "peek") triggerEventPeek(5000);
				setTimeout(() => setShowLowBatteryPulse(false), 5000);
			}
			lowBatteryPulseShownRef.current = true;
		}

		// Reset the "shown" state if battery is charged or threshold is lowered
		if (isCharging || batteryLevel > lowBatteryThreshold) {
			lowBatteryPulseShownRef.current = false;
		}
	}, [
		batteryLevel,
		hasBattery,
		isCharging,
		lowBatteryThreshold,
		isReady,
		effectiveNotchMode,
		triggerEventPeek
	]);

	// Turning focus on says what it does, once the Island is folded: the Dock is gone.
	useEffect(() => {
		if (!isReady) return;
		if (focusWasOn.current !== null && focusWasOn.current !== focusMode)
			setShowFocusPulse(focusMode && !turnedOffRef.current);
		focusWasOn.current = focusMode;
	}, [focusMode, isReady]);
	useEffect(() => {
		if (!showFocusPulse || isHovered) return;
		triggerEventPeek(3000, true);
		const timer = setTimeout(() => setShowFocusPulse(false), 3000);
		return () => clearTimeout(timer);
	}, [showFocusPulse, isHovered, triggerEventPeek]);

	// Weather state (managed by useWeather hook)

	// Media state
	const [isPlaying, setIsPlaying] = useState(false);
	const [mediaInfo, setMediaInfo] = useState<MediaInfo>({
		title: "",
		artist: "",
		is_playing: false,
		has_media: false
	});
	const [albumArtUrl, setAlbumArtUrl] = useState<string | null>(null);
	const [albumArtKey, setAlbumArtKey] = useState(0);
	const latestMediaRef = useRef<MediaInfo>(NO_MEDIA_INFO);
	const mediaAllowedHere = (mediaAllDisplays || isPrimaryNotch) && !turnedOff;
	const mediaAllowedRef = useRef(mediaAllowedHere);
	mediaAllowedRef.current = mediaAllowedHere;
	const sourceAppIcon = useMediaSourceIcon(mediaInfo.source_app);
	// What is on screen, to tell what a new report changes.
	const mediaRef = useRef(mediaInfo);
	const applyMediaInfo = useCallback((info: MediaInfo) => {
		const prev = mediaRef.current;
		const art = info.artwork?.[0] ?? null;
		const artChanged = art !== (prev.artwork?.[0] ?? null);
		setIsPlaying(info.is_playing);
		if (
			prev.title === info.title &&
			prev.artist === info.artist &&
			prev.is_playing === info.is_playing &&
			prev.has_media === info.has_media &&
			prev.source_app === info.source_app &&
			prev.player === info.player &&
			prev.players?.join() === info.players?.join() &&
			!artChanged &&
			prev.position_ms === info.position_ms &&
			(!info.is_playing || prev.position_updated_at === info.position_updated_at) &&
			prev.duration_ms === info.duration_ms
		)
			return;
		mediaRef.current = info;
		setMediaInfo(info);
		if (!artChanged) return;
		setAlbumArtUrl(art);
		if (art) setAlbumArtKey((key) => key + 1);
	}, []);

	// Per-display media: when `bloom-notch-media-all-displays` is off, only
	// the primary notch shows the media widget and media peeks. Other notches
	// still track the latest session so turning the option back on is immediate.
	useEffect(() => {
		if (mediaAllowedHere) {
			applyMediaInfo(latestMediaRef.current);
		} else {
			applyMediaInfo(NO_MEDIA_INFO);
		}
	}, [mediaAllowedHere, applyMediaInfo]);
	const [volume, setVolume] = useState(0.5);
	const [isMuted, setIsMuted] = useState(false);
	// Sliders show 0 while muted, matching the overlay HUD.
	const displayVolume = isMuted ? 0 : volume;
	// Null until the first successful fetch so the pill can't flash a wrong
	// default on startup.
	const [wifiStatus, setWifiStatus] = useState<WifiStatus | null>(null);
	const wifiEnabled = wifiStatus?.enabled ?? false;
	const [bluetoothEnabled, setBluetoothEnabled] = useState(true);
	// Names of connected Bluetooth devices, for the controls tile.
	const [btConnectedNames, setBtConnectedNames] = useState<string[]>([]);
	const [batterySaverEnabled, setBatterySaverEnabled] = useState(false);
	const [currentBrightness, setCurrentBrightness] = useState(50);
	const volumeLevel = useRef<Level>({ now: 0, before: NO_LEVEL_BEFORE });
	const brightnessLevel = useRef<Level>({ now: 0, before: NO_LEVEL_BEFORE });
	const [calendarMonth, setCalendarMonth] = useState(() => {
		const now = new Date();
		return new Date(now.getFullYear(), now.getMonth(), 1);
	});

	const [statusWidgets, setStatusWidgets] = useState<WidgetConfig>({
		left: ["weather"],
		right: ["battery"]
	});

	const statusAlways = useFlag("bloom-notch-status-always");
	const batterySaving = useBatterySaver();
	const offlineBadge = useFlag("bloom-notch-offline-badge", true);
	const [wheelMode, setWheelMode] = useState(() => localStorage.getItem("bloom-notch-wheel-mode"));

	const [windowLabel, setWindowLabel] = useState<string>("");
	useEffect(() => {
		setWindowLabel(getCurrentWebviewWindow().label);
	}, []);
	const isNotch = isNotchWindowLabel(windowLabel);
	const [network, offline] = useNetworkStatus(isNotch);

	// The keyboard language, only while it is beside the clock.
	const [keyboard, nextKeyboard] = useKeyboardLayout(
		isNotch && [...statusWidgets.left, ...statusWidgets.right].includes("keyboard")
	);
	const [showCapsPulse, setShowCapsPulse] = useState(false);
	const capsWere = useRef<boolean | null>(null);
	const capsLock = keyboard?.caps_lock ?? null;
	useEffect(() => {
		const turnedOn = capsLock && capsWere.current === false;
		capsWere.current = capsLock;
		if (!turnedOn || !noticeAllowed("capsLock", focusModeRef.current)) return;
		setShowCapsPulse(true);
		triggerEventPeek(2500);
		const timer = setTimeout(() => setShowCapsPulse(false), 2500);
		return () => {
			clearTimeout(timer);
			setShowCapsPulse(false);
		};
	}, [capsLock, triggerEventPeek]);

	// A newer Bloom Plus on GitHub: the pill says so once, then a green dot stays.
	const [showUpdateIndicator, setShowUpdateIndicator] = useState(
		() => localStorage.getItem("bloom-show-update-indicator") !== "false"
	);
	const newRelease = useNewRelease(windowLabel === "main" && showUpdateIndicator);
	const [showUpdatePulse, setShowUpdatePulse] = useState(false);
	const notchModeForUpdateRef = useRef(effectiveNotchMode);
	notchModeForUpdateRef.current = effectiveNotchMode;
	useEffect(() => {
		if (!newRelease || !noticeAllowed("update", focusModeRef.current)) return;
		setShowUpdatePulse(true);
		if (notchModeForUpdateRef.current === "peek") triggerEventPeek(6000);
		const timer = setTimeout(() => setShowUpdatePulse(false), 6000);
		return () => {
			clearTimeout(timer);
			setShowUpdatePulse(false);
		};
	}, [newRelease, triggerEventPeek]);

	// Remote announcement shown as a persistent notch card until dismissed.
	const {
		announcement,
		dismissed: announcementDismissed,
		dismiss: dismissAnnouncement
	} = useAnnouncement();
	const [deviceAlert, setDeviceAlert] = useState<DeviceAlert | null>(null);
	// Each connected earbud's own levels, as last reported, for Connected devices.
	const [budsById, setBudsById] = useState<Record<string, BudsBattery>>({});
	// The height the Connected devices panel's content needs; the open notch
	// follows it up to DEVICES_MAX_HEIGHT, past which the list scrolls.
	const [devicesContentHeight, setDevicesContentHeight] = useState(DEVICES_MAX_HEIGHT);
	const devicesPanelHeight = Math.min(
		DEVICES_MAX_HEIGHT,
		Math.max(DEVICES_MIN_HEIGHT, devicesContentHeight)
	);
	// True from an alert appearing until its exit animation has finished, so
	// the clock row only comes back once the alert has faded out.
	const [deviceAlertOnScreen, setDeviceAlertOnScreen] = useState(false);
	// Name of the file whose transfer just finished; declared here so isHidden
	// can keep the Island visible while the notice shows.
	const [transferNotice, setTransferNotice] = useState<string | null>(null);
	const [notice, setNotice] = useState<IslandNotice | null>(null);
	const deviceAlertRef = useRef<DeviceAlert | null>(null);
	deviceAlertRef.current = deviceAlert;
	const deviceAlertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (deviceAlertTimerRef.current) clearTimeout(deviceAlertTimerRef.current);
		},
		[]
	);
	const announcementShownRef = useRef<string | null>(null);
	const announcementOpen = !!announcement && !announcementDismissed && !quiet;
	const announcementOpenRef = useRef(false);
	announcementOpenRef.current = announcementOpen;

	const [isScreenFree, setIsScreenFree] = useState(true);
	const [isImpacted, setIsImpacted] = useState(false);
	const [isExpanded, setIsExpanded] = useState(false);
	const [startupAnimating, setStartupAnimating] = useState(false);
	const [bloomMode, setBloomMode] = useState<BloomMode>("status");
	// Out of the way of a full-screen program, unless the search was called over it.
	const isVisible = isScreenFree || bloomMode === "search";
	// A due reminder or a new screenshot holds the collapsed pill as a card (see
	// `dueReminder`). True until its exit animation has finished.
	const [cardOnScreen, setCardOnScreen] = useState(false);
	const [agentSessionsExpanded, setAgentSessionsExpanded] = useState(false);
	const agentAlerts = useAgentAlerts(
		isNotch,
		!isReady ||
			!isVisible ||
			startupAnimating ||
			isOpen ||
			announcementOpen ||
			deviceAlertOnScreen ||
			cardOnScreen ||
			bloomMode === "shelf",
		quiet,
		agentSessionsExpanded
	);
	const agentAlert = agentAlerts.active;
	const agentSessionCount = agentAlerts.sessions.length;
	const agentSessionRows = Math.min(agentSessionCount, AGENT_SESSIONS_MAX_ROWS);
	const agentSessionsHeight =
		36 + AGENT_SESSIONS_CHROME + agentSessionRows * AGENT_SESSION_ROW_HEIGHT;
	const visibleUnread = agentAlerts.unread.filter(
		(entry) =>
			!agentAlert || entry.agent !== agentAlert.agent || entry.session !== agentAlert.session
	);
	const [agentActivityFitWidth, setAgentActivityFitWidth] = useState(264);
	const [agentAlertOnScreen, setAgentAlertOnScreen] = useState(false);
	const agentAlertRef = useRef(agentAlert);
	agentAlertRef.current = agentAlert;
	useLayoutEffect(() => {
		if (agentAlert) setAgentAlertOnScreen(true);
	}, [agentAlert]);
	useEffect(() => {
		// The expanded activity belongs to the live pill; leaving it for a panel,
		// or losing the active session, collapses it.
		if (!agentAlert || isOpen) setAgentSessionsExpanded(false);
	}, [agentAlert, isOpen]);

	const liveActivities = useLiveActivities(windowLabel === "main");
	const [liveExpanded, setLiveExpanded] = useState(false);
	const [liveFitWidth, setLiveFitWidth] = useState(260);
	const liveShown =
		!isOpen &&
		!announcementOpen &&
		!deviceAlertOnScreen &&
		!cardOnScreen &&
		!agentAlert &&
		!agentAlertOnScreen &&
		!focusMode &&
		(bloomMode === "status" || bloomMode === "music") &&
		liveActivities.items.length > 0;
	useEffect(() => {
		if (!liveShown) setLiveExpanded(false);
	}, [liveShown]);

	const [dockMode, setDockMode] = useState(() => {
		const raw = localStorage.getItem("bloom-dock-mode") || "smart";
		if (raw === "auto-hide") return "smart";
		return raw;
	});
	const [dockMonitorModes, setDockMonitorModes] = useState<MonitorModeOverrides>(() =>
		parseMonitorModes(localStorage.getItem(DOCK_MONITOR_MODES_KEY))
	);
	const dockModeHere = resolveBehaviorMode(dockMode, dockMonitorModes, monitorId, "smart");
	const [dockEnabled, setDockEnabled] = useState(
		() => localStorage.getItem("bloom-dock-enabled") !== "false"
	);
	const [isNotchHovered, setIsNotchHovered] = useState(false);

	const [isEdgeHovered, setIsEdgeHovered] = useState(false);
	const [isOverlapped, setIsOverlapped] = useState(false);
	const [interactionState, setInteractionState] = useState<"active" | "grace" | "none">("none");
	const bloomRef = useRef<HTMLDivElement>(null);
	// Measured to fit the hovered status strip; see statusFitWidth.
	const leftWidgetsRef = useRef<HTMLDivElement>(null);
	const rightWidgetsRef = useRef<HTMLDivElement>(null);
	const timeCenterRef = useRef<HTMLDivElement>(null);
	const [watchLeft, watchRight, watchClock] = useMemo(
		() =>
			[leftWidgetsRef, rightWidgetsRef, timeCenterRef].map((ref) => (el: HTMLDivElement) => {
				ref.current = el;
				statusFitObserver.observe(el);
				return () => {
					ref.current = null;
					statusFitObserver.unobserve(el);
				};
			}),
		[statusFitObserver]
	);
	const musicBubbleRef = useRef<HTMLButtonElement>(null);
	const shelfBubbleRef = useRef<HTMLButtonElement>(null);
	const agentBubbleRef = useRef<HTMLButtonElement>(null);
	const reportNotchRect = useRef<(moving?: boolean) => void>(() => {});
	// The pill's target box in window CSS px, and the sender that applies the
	// notch window's region (holding earlier regions while it shrinks).
	const pillTargetRef = useRef<RegionRect | null>(null);
	/** The pill itself, corners and all, without its shadow. */
	const pillRowsRef = useRef<(() => RegionRect[]) | null>(null);
	// Each region sent gets a sequence number; floating bubbles hold their
	// entrance until the region sent after they mounted has been applied.
	const sentRegionSeq = useRef(0);
	const [appliedRegionSeq, setAppliedRegionSeq] = useState(0);
	const sendNotchRegion = useMemo(
		() =>
			createRegionSender((rects) => {
				const seq = ++sentRegionSeq.current;
				invoke("set_window_region", { rects, scale: window.devicePixelRatio })
					.catch(() => {})
					.finally(() => setAppliedRegionSeq((applied) => Math.max(applied, seq)));
			}),
		[]
	);

	/** What there is besides the pill in some shapes: a bar at the top, a satellite. */
	const barRef = useRef<RegionRect | null>(null);
	const satelliteRef = useRef<RegionRect | null>(null);

	// Recomputes the notch window's region from the pill's target box and the
	// floating parts drawn around it, and sends it if it changed. Reads only
	// refs and the DOM, so it is safe to call from any callback.
	const updateNotchRegion = () => {
		if (hasBackdrop.current && pillRowsRef.current) {
			const beside = measureLayoutElements([[".activity-bubble", 0]]).concat(
				measureElements([[".status-tooltip", 0]])
			);
			if (menuRect.current) beside.push(menuRect.current);
			if (barRef.current) beside.push(barRef.current);
			sendNotchRegion([
				...pillRowsRef.current(),
				...(satelliteRef.current
					? roundedRows(satelliteRef.current, CLOSED_RADIUS * scale, "round")
					: []),
				...beside.flatMap((rect) => roundedRows(rect, 12 * scale, "round")),
				...measureElements([[".screen-corner", 0]])
			]);
			return;
		}
		const wanted: RegionRect[] = [];
		const [pill, satellite] = [pillTargetRef.current, satelliteRef.current];
		if (barRef.current) wanted.push(barRef.current);
		if (pill && satellite) {
			// Nothing of theirs in the gap: a click there goes to what is under them.
			const right = satellite.x - SPLIT_GAP * scale;
			wanted.push(
				{ ...pill, width: right - pill.x },
				{ ...pill, x: satellite.x, width: satellite.width + BESIDE * scale }
			);
		} else if (pill) wanted.push(pill);
		// Each floating part, padded to cover what it paints outside its box: a
		// tooltip card's shadow reaches 20px out plus a 6px drop, a bubble's
		// glow less, and the screen corners nothing. Bubbles animate in from a
		// scaled/slid first frame, so measure their settled layout box —
		// otherwise the region keeps only that small initial box and clips the
		// bubble as it grows out beside the pill.
		wanted.push(
			...measureLayoutElements([[".activity-bubble", 16]]),
			...measureElements([
				[".status-tooltip", 28],
				[".screen-corner", 0]
			])
		);
		// The shadow of the menu reaches as far as a tooltip's.
		if (menuRect.current) wanted.push(padRect(menuRect.current, 28));
		sendNotchRegion(wanted);
	};
	const [systemSettingsReady, setSystemSettingsReady] = useState(false);
	const [waitForStartupSplash, setWaitForStartupSplash] = useState(false);
	const initialSystemSyncDone = useRef(false);
	const splashDone = useRef(false);
	const systemSyncQueue = useRef<Promise<void>>(Promise.resolve());
	const appliedDock = useRef<{ enabled: boolean; mode: string } | null>(null);
	const appliedNotchMode = useRef<string | null>(null);

	// Reached with Win+B: it has the keyboard until Escape or another window takes it.
	const [keyboardIn, setKeyboardIn] = useState(false);
	const keyboardInRef = useRef(false);
	/** Where its menu hangs from, in window pixels, and the notice it was opened on. */
	const [menu, setMenu] = useState<{ x: number; top: number; notice: NoticeId | null } | null>(
		null
	);
	const menuRef = useRef(menu);
	menuRef.current = menu;
	const menuRect = useRef<RegionRect | null>(null);

	// Where it is and whether it hangs from the edge or floats under it.
	const islandPosition = useChoice("bloom-notch-position", parseIslandPosition);
	const islandOffset = useChoice("bloom-notch-offset-x", parseIslandOffset);
	const shape = useChoice("bloom-notch-shape", parseIslandShape);
	const split = shape === "split-pill";
	const bar = shape === "top-bar";
	const wing = shape === "corner-wing" ? wingCorner(islandPosition) : null;
	const floats = shape === "pill" || split;
	const restingY = floats ? FLOATING_GAP : 0;
	const [windowWidth, setWindowWidth] = useState(window.innerWidth);

	// Windows' own glass behind it. It is not kept by the backend, and it answers whether
	// there is any: then it fills the region, which has to be as round as the Island.
	const backdrop = useChoice(
		"bloom-backdrop-mode",
		(raw) => BACKDROPS.find((mode) => mode === raw) ?? null
	);
	const hasBackdrop = useRef(false);
	useEffect(() => {
		if (!windowLabel || !isNotch || !backdrop) return;
		let active = true;
		const put = (mode: string) =>
			invoke<boolean>("apply_window_backdrop", { label: windowLabel, mode }).catch((error) => {
				console.error("Putting the backdrop failed:", error);
				return false;
			});
		void put(backdrop).then((on) => {
			if (!active) return;
			hasBackdrop.current = on;
			reportNotchRect.current();
		});
		return () => {
			active = false;
			hasBackdrop.current = false;
			reportNotchRect.current();
			void put("none");
		};
	}, [windowLabel, isNotch, backdrop]);

	const isAnyInteraction =
		isHovered || isNotchHovered || isEdgeHovered || keyboardIn || menu !== null;
	const onboardingReveal = useOnboardingReveal("island");
	const isHidden =
		!onboardingReveal &&
		(!startupAnimating || turnedOff) &&
		!agentAlert &&
		!agentAlertOnScreen &&
		!deviceAlertOnScreen &&
		!cardOnScreen &&
		bloomMode !== "search" &&
		transferNotice === null &&
		notice === null &&
		((effectiveNotchMode === "smart" && isOverlapped && interactionState === "none") ||
			(effectiveNotchMode === "peek" && interactionState === "none" && !eventPeek));

	useEffect(() => {
		if (isAnyInteraction) void loadPanels();
	}, [isAnyInteraction]);

	useEffect(() => {
		if (isAnyInteraction) {
			setInteractionState("active");
		} else if (interactionState !== "none") {
			setInteractionState("grace");
			const timer = setTimeout(() => setInteractionState("none"), 800);
			return () => clearTimeout(timer);
		}
	}, [isAnyInteraction]);

	useEffect(() => {
		if (isNotch) {
			invoke("set_notch_hovered", { hovered: isNotchHovered }).catch(() => {});
		}
	}, [isNotchHovered, isNotch]);

	// Tell the backend whether the notch is actually on screen so a hidden
	// notch (smart/peek mode) stays click-through instead of swallowing clicks
	// in its footprint.
	useEffect(() => {
		if (isNotch) {
			invoke("set_notch_visible", { visible: isVisible && !isHidden }).catch(() => {});
		}
	}, [isVisible, isHidden, isNotch]);

	// Where the Island takes the pointer: the box it has, and while it moves the one that
	// holds that and the one it goes to. Once at the start and once at the end: following
	// it frame by frame was a message to the backend each time.
	const sentRect = useRef("");
	useEffect(() => {
		const report = (moving = false) => {
			if (!bloomRef.current || !isNotch) return;
			// Activity bubbles sit beside the pill and must stay clickable too.
			const rects: RegionRect[] = [
				bloomRef.current,
				musicBubbleRef.current,
				shelfBubbleRef.current,
				agentBubbleRef.current
			]
				.filter((el): el is NonNullable<typeof el> => el !== null)
				.map((el) => el.getBoundingClientRect());
			rects.push(...measureElements([[".line-reach", 0]]));
			for (const { current } of [menuRect, barRef, satelliteRef]) if (current) rects.push(current);
			if (moving && pillTargetRef.current) rects.push(pillTargetRef.current);
			const { x, y, width, height } = unionRect(rects);
			const rect = {
				x: Math.round(x),
				y: Math.round(y),
				width: Math.round(width),
				height: Math.round(height)
			};
			const key = `${Object.values(rect)}@${window.devicePixelRatio}`;
			if (key !== sentRect.current) {
				sentRect.current = key;
				invoke("update_notch_rect", { rect, scale: window.devicePixelRatio }).catch(() => {});
			}
			// Bubbles finishing their entrance land here too.
			updateNotchRegion();
		};
		reportNotchRect.current = report;

		// Another monitor or scale: the backend may have let go of the last one.
		sentRect.current = "";
		report(true);
		const onResize = () => {
			setWindowWidth(window.innerWidth);
			report();
		};
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [isNotch, scale, monitorId]);

	useEffect(() => {
		if (!windowLabel) return;

		// Only animate the main top-bar
		if (windowLabel !== "main") {
			setIsReady(true);
			setIsImpacted(true);
			setIsExpanded(true);
			// Built after the main one's: it needs its own drop target.
			if (isNotchWindowLabel(windowLabel)) invoke("setup_shelf_drop").catch(() => {});
			return;
		}

		const proceedWithStartup = () => {
			const checkVisibility = async () => {
				try {
					const win = getCurrentWebviewWindow();
					const visible = await win.isVisible();
					if (visible) {
						setStartupAnimating(true);
						setIsReady(true);
						// The window is shown here; WebView2 may only create its
						// render child now, so refresh the drop targets.
						invoke("setup_shelf_drop").catch(() => {});
						setTimeout(() => {
							setIsImpacted(true);
							setIsExpanded(true);
						}, 240);
						setTimeout(() => setStartupAnimating(false), 1500);
						return true;
					}
				} catch (e) {}
				return false;
			};

			const interval = setInterval(async () => {
				if (await checkVisibility()) clearInterval(interval);
			}, 100);

			checkVisibility();
			return interval;
		};

		// Mirror Overlay.tsx's splash decision so we only wait when a splash will actually fire.
		// Overlay always emits splash-done, but on a normal relaunch it emits it near-instantly
		// (after one async getVersion() call) — before this listener would be registered.
		// By making the same decision here we avoid a race and avoid any unnecessary delay.
		const firstRun = localStorage.getItem("bloom-first-run") === null;
		const storedVersion = localStorage.getItem("bloom-app-version");

		const waitForSplash = () => {
			// Splash is definitely coming — register listener now (2800ms animation gives us plenty of time)
			let started = false;
			let interval: any;
			const unlistenSplash = listen("splash-done", () => {
				if (started) return;
				started = true;
				interval = proceedWithStartup();
				unlistenSplash.then((fn) => fn());
			});
			const safetyTimer = setTimeout(() => {
				if (started) return;
				started = true;
				interval = proceedWithStartup();
				unlistenSplash.then((fn) => fn());
			}, 6000);
			return () => {
				clearTimeout(safetyTimer);
				if (interval) clearInterval(interval);
				unlistenSplash.then((fn) => fn());
			};
		};

		if (firstRun || storedVersion === null) {
			// Splash is definitely showing — wait for it
			return waitForSplash();
		}

		// Has a version key — need async check to know if version changed
		let interval: any;
		let disposed = false;
		let cleanupSplash: (() => void) | undefined;
		getVersion()
			.then((currentVersion) => {
				if (disposed) return;
				if (storedVersion !== currentVersion) {
					// Version changed — splash is coming, wait for it
					// (splash takes 2800ms so there's plenty of time to register the listener)
					cleanupSplash = waitForSplash();
				} else {
					// Same version — no splash, start immediately
					interval = proceedWithStartup();
				}
			})
			.catch(() => {
				if (disposed) return;
				interval = proceedWithStartup();
			});
		return () => {
			disposed = true;
			cleanupSplash?.();
			if (interval) clearInterval(interval);
		};
	}, [windowLabel]);

	// Settings state
	const [settingsWeatherEnabled, setSettingsWeatherEnabled] = useState(
		() => localStorage.getItem("bloom-weather-enabled") !== "false"
	);
	const [calendarMondayFirst, setCalendarMondayFirst] = useState(
		() => localStorage.getItem("bloom-calendar-monday-first") === "true"
	);
	const [settingsCalendarEnabled, setSettingsCalendarEnabled] = useState(
		() => localStorage.getItem("bloom-calendar-enabled") !== "false"
	);
	const [settingsTimerEnabled, setSettingsTimerEnabled] = useState(
		() => localStorage.getItem("bloom-notch-timer-enabled") === "true"
	);
	// Which panels the notch shows. Calendar and Controls are on by default;
	// Connected devices (and panels added later) are opt-in.
	const [settingsControlsPanelEnabled, setSettingsControlsPanelEnabled] = useState(
		() => localStorage.getItem("bloom-notch-command-center-enabled") !== "false"
	);
	const [settingsDevicesPanelEnabled, setSettingsDevicesPanelEnabled] = useState(
		() => localStorage.getItem("bloom-notch-devices-enabled") === "true"
	);
	const [settingsNotesPanelEnabled, setSettingsNotesPanelEnabled] = useState(
		() => localStorage.getItem("bloom-notch-notes-enabled") === "true"
	);
	const [settingsClipboardPanelEnabled, setSettingsClipboardPanelEnabled] = useState(
		() => localStorage.getItem("bloom-notch-clipboard-enabled") === "true"
	);
	const [clipboardPersist, setClipboardPersist] = useState(
		() => localStorage.getItem("bloom-clipboard-persist") === "true"
	);
	const [settingsSystemPanelEnabled, setSettingsSystemPanelEnabled] = useState(
		() => localStorage.getItem("bloom-notch-system-enabled") === "true"
	);
	const weatherPanelEnabled = useFlag("bloom-notch-weather-enabled");
	const mirrorEnabled = useFlag("bloom-notch-mirror-enabled");
	const ambientEnabled = useFlag("bloom-notch-ambient-enabled");
	const prompterEnabled = useFlag("bloom-notch-prompter-enabled");
	const gardenEnabled = useFlag("bloom-notch-garden-enabled");
	const voiceEnabled = useFlag("bloom-notch-voice-enabled");
	const clockFace = useChoice(CLOCK_FACE_KEY, parseClockFace);
	useEffect(() => {
		if (!isAnyInteraction) return;
		if (mirrorEnabled) void loadMirrorNotch();
		if (ambientEnabled) void loadAmbientSound();
		if (prompterEnabled) void loadTeleprompter();
		if (gardenEnabled) void Promise.all([loadFocusGarden(), loadGrowingFlower()]);
		if (voiceEnabled) void loadVoiceRecorder();
	}, [
		isAnyInteraction,
		mirrorEnabled,
		ambientEnabled,
		prompterEnabled,
		gardenEnabled,
		voiceEnabled
	]);
	const captureHidden = useFlag("bloom-hide-from-capture");
	const swipeMedia = useFlag("bloom-notch-swipe-media");
	const shelfActionsEnabled = useFlag("bloom-shelf-actions");
	const [closedMedia, setClosedMedia] = useState(() =>
		asClosedMedia(localStorage.getItem("bloom-notch-closed-media"))
	);
	const springs = useSprings();
	const searchEnabled = useFlag("bloom-search-enabled");
	const [searchHotkey, setSearchHotkey] = useState(() =>
		localStorage.getItem("bloom-search-hotkey")
	);
	useEffect(() => {
		const idle = requestIdleCallback(() => {
			if (searchEnabled) void loadLauncher();
			void loadCards();
		});
		return () => cancelIdleCallback(idle);
	}, [searchEnabled]);
	const remindersEnabled = useFlag("bloom-reminders-enabled");
	const greetingEnabled = useFlag("bloom-day-greeting");
	const privacyEnabled = useFlag("bloom-privacy-indicator");
	const connectedDevices = useConnectedDevices(
		isNotch && settingsDevicesPanelEnabled && !turnedOff
	);
	const [settingsTimerSoundEnabled, setSettingsTimerSoundEnabled] = useState(
		() => localStorage.getItem("bloom-timer-sound-enabled") !== "false"
	);
	const [settingsMusicModeEnabled, setSettingsMusicModeEnabled] = useState(
		() => localStorage.getItem("bloom-music-mode-enabled") !== "false"
	);
	const [rememberPanelEnabled, setRememberPanelEnabled] = useState(
		() =>
			(localStorage.getItem("bloom-notch-remember-panel") ??
				localStorage.getItem("bloom-notch-click-to-open")) !== "false"
	);
	const rememberPanelEnabledRef = useRef(rememberPanelEnabled);
	rememberPanelEnabledRef.current = rememberPanelEnabled;
	const [defaultPanel, setDefaultPanel] = useState<NotchPanel>(
		() => asNotchPanel(localStorage.getItem("bloom-notch-default-panel")) ?? "calendar"
	);
	// The panel the open notch was last left on. Opening the notch returns to it,
	// across restarts too (bloom-notch-last-panel).
	const [lastPanel, setLastPanel] = useState<NotchPanel | null>(() =>
		asNotchPanel(localStorage.getItem("bloom-notch-last-panel"))
	);
	const [settingsMusicCompactNotch, setSettingsMusicCompactNotch] = useState(
		() => localStorage.getItem("bloom-music-compact-notch") !== "false"
	);
	const [shelfPersist, setShelfPersist] = useState(
		() => localStorage.getItem("bloom-shelf-persist") === "true"
	);
	const [settingsVisualizerEnabled, setSettingsVisualizerEnabled] = useState(
		() => localStorage.getItem("bloom-visualizer-enabled") !== "false"
	);
	const [settingsAlbumArtEnabled, setSettingsAlbumArtEnabled] = useState(
		() => localStorage.getItem("bloom-media-album-art-enabled") !== "false"
	);
	const [settingsAmbienceEnabled, setSettingsAmbienceEnabled] = useState(
		() => localStorage.getItem("bloom-media-ambience-enabled") !== "false"
	);
	const [glowMode, setGlowMode] = useState<NotchGlow>(() =>
		parseGlow(localStorage.getItem("bloom-notch-glow"))
	);
	const [glowReactive, setGlowReactive] = useState(
		() => localStorage.getItem("bloom-notch-glow-reactive") === "true"
	);
	const [glowAlways, setGlowAlways] = useState(
		() => localStorage.getItem("bloom-notch-glow-always") === "true"
	);
	const [glowAccent, setGlowAccent] = useState<string | null>(null);
	const [glowWallpaper, setGlowWallpaper] = useState<string | null>(null);
	const glowRef = useRef<HTMLDivElement>(null);

	// Windows accent color for the "accent" glow.
	useEffect(() => {
		if (glowMode !== "accent") return;
		let cancelled = false;
		invoke<string>("get_system_accent_color")
			.then((c) => !cancelled && setGlowAccent(c))
			.catch(() => {});
		const unlisten = listen<string>("system-accent-changed", (event) =>
			setGlowAccent(event.payload)
		);
		return () => {
			cancelled = true;
			unlisten.then((fn) => fn());
		};
	}, [glowMode]);

	// Average wallpaper color for the "wallpaper" glow. The backend caches it
	// and notices a changed wallpaper, so asking whenever the island opens is cheap.
	useEffect(() => {
		if (glowMode !== "wallpaper" || !isOpen) return;
		let cancelled = false;
		invoke<string>("get_wallpaper_color")
			.then((c) => !cancelled && setGlowWallpaper(c))
			.catch(() => !cancelled && setGlowWallpaper(null));
		return () => {
			cancelled = true;
		};
	}, [glowMode, isOpen]);

	// The glow pulses with the music: the visualizer levels go straight to a CSS
	// variable (about 30 times a second, no React re-render).
	useEffect(() => {
		if (!glowReactive || !isPlaying || !isOpen || glowMode === "off" || batterySaving) return;
		if (motionReduced()) return;
		let last = 0;
		const unlisten = listen<{ frequencies: number[] }>("audio-visualization", (event) => {
			const now = performance.now();
			if (now - last < 33) return;
			last = now;
			glowRef.current?.style.setProperty(
				"--notch-glow-level",
				String(reactiveIntensity(event.payload.frequencies))
			);
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, [glowReactive, isPlaying, isOpen, glowMode, batterySaving]);
	const [settingsCompactGlowEnabled, setSettingsCompactGlowEnabled] = useState(
		() => localStorage.getItem("bloom-media-compact-glow-enabled") !== "false"
	);
	const [settingsCornersEnabled, setSettingsCornersEnabled] = useState(
		() => localStorage.getItem("bloom-corners-enabled") === "true"
	);
	const [edgeShineEnabled, setEdgeShineEnabled] = useState(
		() => localStorage.getItem("bloom-edge-shine-enabled") !== "false"
	);
	const [mediaLayout, setMediaLayout] = useState<"classic" | "compact">(
		() => (localStorage.getItem("bloom-media-layout") as "classic" | "compact") || "classic"
	);
	const [compactVolumeExpanded, setCompactVolumeExpanded] = useState(false);
	// The player gives its place to the list of audio outputs.
	const [choosingOutput, setChoosingOutput] = useState(false);
	const [lyricsShown, setLyricsShown] = useState(false);

	// Weather hook
	const {
		temperature,
		weatherCondition,
		weatherIcon: WeatherIcon,
		cityName,
		tempUnit
	} = useWeather(
		settingsWeatherEnabled &&
			(split || [...statusWidgets.left, ...statusWidgets.right].includes("weather")),
		isHovered || isOpen
	);

	useEffect(() => {
		if (!windowLabel) return;
		let cancelled = false;

		// Read before this window rendered, and kept up to date since.
		Promise.resolve(getBootSettings() ?? invoke("load_settings"))
			.then(async (settings: any) => {
				if (cancelled) return;
				const getVal = (key: string, fallback: string | null = null) => {
					const val = settings[key];
					if (val !== undefined && val !== null) return String(val);
					const local = localStorage.getItem(key);
					if (local !== null) return local;
					return fallback;
				};

				setLocale(resolveLanguage(getVal("bloom-language")));
				setSettingsWeatherEnabled(getVal("bloom-weather-enabled", "true") !== "false");
				setSettingsCalendarEnabled(getVal("bloom-calendar-enabled", "true") !== "false");
				setSettingsTimerEnabled(getVal("bloom-notch-timer-enabled", "false") === "true");
				setCalendarMondayFirst(getVal("bloom-calendar-monday-first", "false") === "true");
				setSettingsControlsPanelEnabled(
					getVal("bloom-notch-command-center-enabled", "true") !== "false"
				);
				setSettingsDevicesPanelEnabled(getVal("bloom-notch-devices-enabled", "false") === "true");
				setSettingsNotesPanelEnabled(getVal("bloom-notch-notes-enabled", "false") === "true");
				setSettingsClipboardPanelEnabled(
					getVal("bloom-notch-clipboard-enabled", "false") === "true"
				);
				setClipboardPersist(getVal("bloom-clipboard-persist", "false") === "true");
				setSettingsSystemPanelEnabled(getVal("bloom-notch-system-enabled", "false") === "true");
				setSettingsTimerSoundEnabled(getVal("bloom-timer-sound-enabled", "true") !== "false");
				setSettingsMusicModeEnabled(getVal("bloom-music-mode-enabled", "true") !== "false");
				setRememberPanelEnabled(
					(getVal("bloom-notch-remember-panel") ?? getVal("bloom-notch-click-to-open", "true")) !==
						"false"
				);
				setDefaultPanel(asNotchPanel(getVal("bloom-notch-default-panel")) ?? "calendar");
				setShelfPersist(getVal("bloom-shelf-persist", "false") === "true");
				setSettingsMusicCompactNotch(getVal("bloom-music-compact-notch", "true") !== "false");
				setLastPanel(asNotchPanel(getVal("bloom-notch-last-panel")));
				const viz =
					getVal("bloom-media-visualizer-enabled") ?? getVal("bloom-visualizer-enabled", "true");
				setSettingsVisualizerEnabled(viz !== "false");
				setSettingsAlbumArtEnabled(getVal("bloom-media-album-art-enabled", "true") !== "false");
				setSettingsAmbienceEnabled(getVal("bloom-media-ambience-enabled", "true") !== "false");
				setGlowMode(parseGlow(getVal("bloom-notch-glow") ?? null));
				setGlowReactive(getVal("bloom-notch-glow-reactive", "false") === "true");
				setGlowAlways(getVal("bloom-notch-glow-always", "false") === "true");
				setSettingsCompactGlowEnabled(
					getVal("bloom-media-compact-glow-enabled", "true") !== "false"
				);
				setSettingsCornersEnabled(getVal("bloom-corners-enabled", "false") === "true");
				setEdgeShineEnabled(getVal("bloom-edge-shine-enabled", "true") !== "false");
				setTimeFormat24h(getVal("bloom-time-format-24h") === "true");
				setFocusMode(getVal("bloom-focus-mode", "false") === "true");
				setTransfersEnabled(getVal("bloom-notch-transfers-enabled", "false") === "true");

				const thresholdStr = getVal("bloom-low-battery-threshold", "20");
				if (thresholdStr) setLowBatteryThreshold(parseInt(thresholdStr as string));

				const nMode = getVal("bloom-notch-mode", "fixed");
				if (nMode) {
					const mapped = nMode === "auto-hide" ? "smart" : nMode;
					setNotchMode(mapped);
				}
				setNotchMonitorModes(parseMonitorModes(getVal(NOTCH_MONITOR_MODES_KEY, "{}")));

				const rawDockMode = getVal("bloom-dock-mode", "smart") as string;
				const loadedDockMode = rawDockMode === "auto-hide" ? "smart" : rawDockMode;
				setDockMode(loadedDockMode);
				setDockMonitorModes(parseMonitorModes(getVal(DOCK_MONITOR_MODES_KEY, "{}")));
				setDockEnabled(getVal("bloom-dock-enabled", "true") === "true");
				setMediaAllDisplays(getVal(NOTCH_MEDIA_ALL_DISPLAYS_KEY, "true") !== "false");

				if (windowLabel === "main") {
					const firstRun = localStorage.getItem("bloom-first-run") === null;
					if (firstRun) {
						// Startup is an explicit choice in first-time setup.
						localStorage.setItem("bloom-first-run", "done");
					}
					const storedVersion = localStorage.getItem("bloom-app-version");
					let waitForSplash = firstRun || storedVersion === null;
					if (!waitForSplash) {
						try {
							waitForSplash = storedVersion !== (await getVersion());
						} catch {
							// Version lookup is optional; continue startup without a splash.
						}
					}
					if (cancelled) return;
					setWaitForStartupSplash(waitForSplash);
					setSystemSettingsReady(true);
				}

				const scaleVal = getVal("bloom-scale");
				if (scaleVal !== null) setScale(parseFloat(scaleVal));

				const widgetsVal = getVal("bloom-status-widgets");
				if (widgetsVal) {
					try {
						const parsed = JSON.parse(widgetsVal);
						if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
							setStatusWidgets(parsed);
						}
					} catch {}
				}
			})
			.catch((error) => {
				console.error(error);
				if (!cancelled && windowLabel === "main") setSystemSettingsReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, [windowLabel]); // eslint-disable-line react-hooks/exhaustive-deps

	// A new installation starts with the hour, the week and the degrees of its
	// country. What is already saved, and who already uses Bloom, stay as they are.
	useEffect(() => {
		if (windowLabel !== "main") return;
		void (async () => {
			if (await invoke<boolean>("get_onboarding_completed").catch(() => true)) return;
			const region = await loadRegion();
			const saved = getBootSettings();
			if (!saved) return;
			const values = region ? freshDefaults(region, saved) : {};
			if (saved["bloom-control-buttons"] == null)
				values["bloom-control-buttons"] = FRESH_CONTROL_BUTTONS;
			if (Object.keys(values).length) await saveSettings(values);
		})().catch(console.error);
	}, [windowLabel]);

	useEffect(() => {
		// Disable context menu globally
		const preventContext = (e: MouseEvent) => e.preventDefault();
		document.addEventListener("contextmenu", preventContext);

		const unlistenVisibility = listen<boolean>("visibility-change", (event) => {
			setIsScreenFree(event.payload);
		});

		const unlistenNotchOverlap = listen<boolean>("notch-overlap", (event) => {
			setIsOverlapped(event.payload);
		});

		const unlistenNotchEdgeHover = listen<boolean>("notch-edge-hover", (event) => {
			setIsEdgeHovered(event.payload);
		});

		let touchTimer: ReturnType<typeof setTimeout> | undefined;
		const unlistenTouchEdge = listen(
			"touch-edge-trigger",
			() => {
				setIsEdgeHovered(true);
				clearTimeout(touchTimer);
				touchTimer = setTimeout(() => setIsEdgeHovered(false), TOUCH_REVEAL_MS);
			},
			// Without it, the edge of the Dock or of another display would open this one too.
			{ target: getCurrentWebviewWindow().label }
		);

		// The backend emits this when the window flips to click-through while
		// the webview still thinks the pointer is inside the notch (it cannot
		// receive the mouseleave once the window is click-through).
		const unlistenNotchPointerLeft = listen("notch-pointer-left", () => {
			// Only the main one can have the keyboard, whose loss closes the menu.
			if (windowLabel !== "main") setMenu(null);
			releaseNotchHover();
		});

		return () => {
			unlistenVisibility.then((f) => f());
			unlistenNotchOverlap.then((f) => f());
			unlistenNotchEdgeHover.then((f) => f());
			clearTimeout(touchTimer);
			unlistenTouchEdge.then((f) => f());
			unlistenNotchPointerLeft.then((f) => f());
			document.removeEventListener("contextmenu", preventContext);
		};
	}, [windowLabel]);

	// Settings sync — consolidated dispatch for all settings events
	useSettingsSync(
		{
			"bloom-weather-enabled": { set: setSettingsWeatherEnabled, defaultValue: true },
			"bloom-search-hotkey": { set: setSearchHotkey, defaultValue: null },
			"bloom-calendar-enabled": { set: setSettingsCalendarEnabled, defaultValue: true },
			"bloom-notch-timer-enabled": { set: setSettingsTimerEnabled, defaultValue: false },
			"bloom-calendar-monday-first": { set: setCalendarMondayFirst, defaultValue: false },
			"bloom-notch-command-center-enabled": {
				set: setSettingsControlsPanelEnabled,
				defaultValue: true
			},
			"bloom-notch-devices-enabled": { set: setSettingsDevicesPanelEnabled, defaultValue: false },
			"bloom-notch-system-enabled": { set: setSettingsSystemPanelEnabled, defaultValue: false },
			"bloom-notch-notes-enabled": { set: setSettingsNotesPanelEnabled, defaultValue: false },
			"bloom-notch-clipboard-enabled": setSettingsClipboardPanelEnabled,
			"bloom-clipboard-persist": setClipboardPersist,
			"bloom-timer-sound-enabled": { set: setSettingsTimerSoundEnabled, defaultValue: true },
			"bloom-music-mode-enabled": { set: setSettingsMusicModeEnabled, defaultValue: true },
			"bloom-notch-remember-panel": { set: setRememberPanelEnabled, defaultValue: true },
			"bloom-notch-default-panel": {
				set: (v: unknown) => setDefaultPanel(asNotchPanel(v) ?? "calendar"),
				defaultValue: "calendar"
			},
			"bloom-shelf-persist": setShelfPersist,
			"bloom-music-compact-notch": { set: setSettingsMusicCompactNotch, defaultValue: true },
			"bloom-notch-last-panel": (v: unknown) => setLastPanel(asNotchPanel(v)),
			"bloom-media-visualizer-enabled": { set: setSettingsVisualizerEnabled, defaultValue: true },
			"bloom-visualizer-enabled": { set: setSettingsVisualizerEnabled, defaultValue: true },
			"bloom-media-album-art-enabled": { set: setSettingsAlbumArtEnabled, defaultValue: true },
			"bloom-media-ambience-enabled": { set: setSettingsAmbienceEnabled, defaultValue: true },
			"bloom-notch-glow": {
				set: (v: unknown) => setGlowMode(parseGlow(String(v))),
				defaultValue: "album"
			},
			"bloom-notch-glow-reactive": { set: setGlowReactive, defaultValue: false },
			"bloom-notch-glow-always": { set: setGlowAlways, defaultValue: false },
			"bloom-media-compact-glow-enabled": {
				set: setSettingsCompactGlowEnabled,
				defaultValue: true
			},
			"bloom-media-layout": { set: setMediaLayout, defaultValue: "classic" },
			"bloom-corners-enabled": { set: setSettingsCornersEnabled, defaultValue: false },
			"bloom-edge-shine-enabled": { set: setEdgeShineEnabled, defaultValue: true },
			"bloom-scale": { set: setScale, defaultValue: 1 },
			"bloom-low-battery-threshold": { set: setLowBatteryThreshold, defaultValue: 20 },
			"bloom-focus-mode": setFocusMode,
			"bloom-notch-wheel-mode": { set: setWheelMode, defaultValue: "panels" },
			"bloom-notch-closed-media": {
				set: (v) => setClosedMedia(asClosedMedia(v)),
				defaultValue: "cover"
			},
			[HIDDEN_UNTIL_KEY]: { set: (v) => setHiddenUntil(Number(v) || 0), defaultValue: 0 },
			"bloom-notch-transfers-enabled": { set: setTransfersEnabled, defaultValue: false },
			"bloom-dock-enabled": { set: setDockEnabled, defaultValue: true },
			"bloom-dock-mode": {
				set: (v) => setDockMode(v === "auto-hide" ? "smart" : v),
				defaultValue: "smart"
			},
			"bloom-notch-mode": {
				set: (v) => setNotchMode(v === "auto-hide" ? "smart" : v),
				defaultValue: "fixed"
			},
			[NOTCH_MONITOR_MODES_KEY]: {
				set: (value) => setNotchMonitorModes(parseMonitorModes(value)),
				defaultValue: "{}"
			},
			[DOCK_MONITOR_MODES_KEY]: {
				set: (value) => setDockMonitorModes(parseMonitorModes(value)),
				defaultValue: "{}"
			},
			[NOTCH_MEDIA_ALL_DISPLAYS_KEY]: { set: setMediaAllDisplays, defaultValue: true },
			"bloom-status-widgets": {
				set: (value) => {
					try {
						const parsed = JSON.parse(value);
						if (parsed && Array.isArray(parsed.left) && Array.isArray(parsed.right)) {
							setStatusWidgets(parsed);
						}
					} catch {}
				},
				defaultValue: JSON.stringify({ left: ["weather"], right: ["battery"] })
			},
			"bloom-show-update-indicator": {
				set: (value) => setShowUpdateIndicator(String(value) === "true"),
				defaultValue: true
			},
			"bloom-time-format-24h": { set: setTimeFormat24h, defaultValue: false },
			"bloom-language": {
				set: (value) => setLocale(resolveLanguage(String(value))),
				defaultValue: "system"
			}
		},
		[windowLabel]
	);

	// One owner applies the latest window settings. Superseded splash timers and
	// retries are cancelled; an in-flight command finishes before the new state
	// is applied, so an old startup retry cannot overwrite a user change.
	// Focus mode asks the backend for a non-fixed Dock so no work area stays reserved.
	const backendDockMode = effectiveDockMode(dockMode, focusMode);
	const backendNotchMode = putAway ? "peek" : notchMode;
	useEffect(() => {
		if (windowLabel !== "main" || !systemSettingsReady) return;

		let cancelled = false;
		let started = false;
		let attempts = 0;
		let startTimer: number | undefined;
		let splashTimer: number | undefined;
		let retryTimer: number | undefined;
		let settleTimer: number | undefined;
		let unlistenSplash: (() => void) | undefined;

		const reconcile = () => {
			systemSyncQueue.current = systemSyncQueue.current
				.catch(() => {})
				.then(async () => {
					if (cancelled) return;
					try {
						if (dockEnabled) {
							if (!appliedDock.current?.enabled) {
								await invoke("init_dock", { mode: backendDockMode });
								appliedDock.current = { enabled: true, mode: backendDockMode };
							} else if (appliedDock.current.mode !== backendDockMode) {
								await invoke("change_dock_mode", { mode: backendDockMode });
								appliedDock.current = { enabled: true, mode: backendDockMode };
							}
						} else if (appliedDock.current?.enabled !== false) {
							await invoke("toggle_dock", { enable: false });
							appliedDock.current = { enabled: false, mode: backendDockMode };
						}
						if (cancelled) return;
						if (appliedNotchMode.current !== backendNotchMode) {
							await invoke("change_notch_mode", { mode: backendNotchMode });
							appliedNotchMode.current = backendNotchMode;
						}
						if (cancelled) return;
						await invoke("sync_appbar");
						if (cancelled) return;
						const wasInitialSync = !initialSystemSyncDone.current;
						initialSystemSyncDone.current = true;
						if (wasInitialSync) {
							settleTimer = window.setTimeout(() => {
								if (!cancelled) {
									systemSyncQueue.current = systemSyncQueue.current
										.catch(() => {})
										.then(() => invoke<void>("sync_appbar"))
										.catch((error) => console.error("AppBar settle failed", error));
								}
							}, 1000);
						}
					} catch (error) {
						console.error("Window reconciliation failed", error);
						if (!cancelled && attempts++ < 1) {
							retryTimer = window.setTimeout(reconcile, 1000);
						}
					}
				});
		};

		const start = () => {
			if (cancelled || started) return;
			started = true;
			splashDone.current = true;
			if (splashTimer !== undefined) window.clearTimeout(splashTimer);
			unlistenSplash?.();
			startTimer = window.setTimeout(reconcile, initialSystemSyncDone.current ? 0 : 400);
		};

		if (waitForStartupSplash && !splashDone.current && !initialSystemSyncDone.current) {
			void listen("splash-done", start)
				.then((unlisten) => {
					if (cancelled || started) unlisten();
					else unlistenSplash = unlisten;
				})
				.catch(() => start());
			splashTimer = window.setTimeout(start, 6000);
		} else {
			start();
		}

		return () => {
			cancelled = true;
			for (const timer of [startTimer, splashTimer, retryTimer, settleTimer]) {
				if (timer !== undefined) window.clearTimeout(timer);
			}
			unlistenSplash?.();
		};
	}, [
		windowLabel,
		systemSettingsReady,
		waitForStartupSplash,
		dockEnabled,
		backendDockMode,
		backendNotchMode
	]);

	// Shelf: files and selected text stashed in the notch via drag-and-drop.
	// Files are stored as plain paths (references, never copies). Session-scoped
	// by default; the bloom-shelf-persist setting keeps items across restarts.
	const [shelfItems, setShelfItems] = useState<ShelfItem[]>(() => {
		if (localStorage.getItem("bloom-shelf-persist") !== "true") return [];
		try {
			const saved = localStorage.getItem("bloom-shelf-items");
			const parsed = saved ? JSON.parse(saved) : [];
			if (!Array.isArray(parsed)) return [];
			return parsed
				.filter((i): i is ShelfItem => {
					if (typeof i?.id !== "string" || typeof i?.name !== "string") return false;
					// Items stored before text support have no `type`; treat as files.
					if (i.type === "text") return typeof i.text === "string";
					return typeof i.path === "string";
				})
				.map((i) => ({ ...i, type: i.type === "text" ? "text" : "file" }));
		} catch {
			return [];
		}
	});
	// Every Island shares the storage: only the main one writes what is kept.
	useEffect(() => {
		if (windowLabel !== "main") return;
		try {
			if (shelfPersist) {
				localStorage.setItem("bloom-shelf-items", JSON.stringify(shelfItems));
			} else {
				localStorage.removeItem("bloom-shelf-items");
			}
		} catch {
			/* storage full or unavailable — shelf just won't persist */
		}
	}, [windowLabel, shelfItems, shelfPersist]);

	// Clipboard history. The backend reports every copy, so the list fills up even
	// while the panel is closed; it stays in memory unless bloom-clipboard-persist
	// is on, which keeps it in a file only this Windows user can read. Nothing is
	// collected while the panel is off.
	const [clipboardItems, setClipboardItems] = useState<RichClip[]>(NO_CLIPS);
	/** The file was read: before that, saving would write over it. */
	const [clipboardRead, setClipboardRead] = useState(false);
	useEffect(() => {
		if (!windowLabel) return;
		let active = true;
		void (async () => {
			const key = "bloom-clipboard-history";
			const old = localStorage.getItem(key);
			const kept =
				localStorage.getItem("bloom-clipboard-persist") === "true" &&
				localStorage.getItem("bloom-notch-clipboard-enabled") === "true";
			const saved = kept
				? await invoke("load_clipboard_rich_history").catch((error) => {
						// Of another user or broken: it cannot be read again either.
						console.error("Could not read the clipboard history:", error);
						return null;
					})
				: null;
			let entries = kept ? readClips(saved) : NO_CLIPS;
			if (kept && !entries.length && old !== null)
				entries = unpackHistory([], old).map((entry) => ({ ...entry, pinned: false }));
			// An older Bloom left it unencrypted. It goes once it is safe in the file.
			if (windowLabel === "main") {
				if (old !== null) {
					if (entries.length) await invoke("save_clipboard_rich_history", { items: entries });
					localStorage.removeItem(key);
				}
				if (getBootSettings()?.[key] != null) await invoke("save_setting", { key, value: null });
			}
			if (!active) return;
			// What was copied meanwhile stays on top.
			setClipboardItems((now) => restoreClips(now, entries));
			setClipboardRead(true);
		})().catch((error) => console.error("Could not move the clipboard history:", error));
		return () => {
			active = false;
		};
	}, [windowLabel]);
	const clipboardEnabledRef = useRef(settingsClipboardPanelEnabled);
	clipboardEnabledRef.current = settingsClipboardPanelEnabled;
	useEffect(() => {
		if (!isNotch) return;
		const unlisten = listen<{ text: string }>("clipboard-changed", ({ payload }) => {
			if (!clipboardEnabledRef.current) return;
			setClipboardItems((prev) => pushText(prev, payload.text));
		});
		// Only with `bloom-clipboard-images`, and only to the main Island.
		const unlistenImage = listen<Capture>("clipboard-image-changed", ({ payload }) => {
			if (!clipboardEnabledRef.current) return;
			setClipboardItems((prev) => pushImage(prev, payload));
		});
		return () => {
			unlisten.then((f) => f());
			unlistenImage.then((f) => f());
		};
	}, [isNotch]);
	useEffect(() => {
		if (!settingsClipboardPanelEnabled) setClipboardItems(NO_CLIPS);
	}, [settingsClipboardPanelEnabled]);
	// No longer kept: the pictures are files, and they go with the history.
	useEffect(() => {
		if (!clipboardPersist)
			setClipboardItems((prev) =>
				prev.some(({ image }) => image) ? prev.filter(({ image }) => !image) : prev
			);
	}, [clipboardPersist]);
	// An empty one leaves no file, nor any picture: it is saved empty even when the history
	// is not kept, once there are no pictures left in it.
	const clipboardKept =
		clipboardPersist && settingsClipboardPanelEnabled ? clipboardItems : NO_CLIPS;
	const picturesInUse = !clipboardKept.length && clipboardItems.some(({ image }) => image);
	useEffect(() => {
		if (windowLabel !== "main" || !clipboardRead || picturesInUse) return;
		invoke("save_clipboard_rich_history", { items: clipboardKept }).catch(console.error);
	}, [windowLabel, clipboardRead, clipboardKept, picturesInUse]);
	const pasteClipboardEntry = (text: string) => {
		foldNotch();
		invoke("paste_text", { text }).catch(console.error);
	};

	// Drop file references whose files are gone (moved/deleted/drive unplugged)
	// once at startup, so a persisted shelf does not accumulate dead entries.
	// Text items are always kept.
	const shelfPrunedRef = useRef(false);
	useEffect(() => {
		if (shelfPrunedRef.current) return;
		shelfPrunedRef.current = true;
		const filePaths = shelfItems
			.filter((i) => i.type === "file" && i.path)
			.map((i) => i.path as string);
		if (filePaths.length === 0) return;
		invoke<string[]>("shelf_prune", { paths: filePaths })
			.then((existing) => {
				const alive = new Set(existing);
				const checked = new Set(filePaths);
				setShelfItems((prev) => {
					// Files dropped while the check ran were not checked; keep them.
					const kept = prev.filter(
						(i) =>
							i.type !== "file" ||
							(i.path !== undefined && (!checked.has(i.path) || alive.has(i.path)))
					);
					return kept.length === prev.length ? prev : kept;
				});
			})
			.catch(() => {});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Previews are generated lazily per path and cached. Images, PDFs, Office
	// files with a saved thumbnail, and anything Windows can thumbnail (videos,
	// folders...) show a picture; documents and text files show their opening
	// text; the rest fall back to an icon for their type. Text items render
	// their content.
	const [shelfThumbs, setShelfThumbs] = useState<Record<string, ShelfPreview>>({});
	const shelfThumbPending = useRef<Set<string>>(new Set());
	useEffect(() => {
		for (const item of shelfItems) {
			if (item.type !== "file" || !item.path) continue;
			const path = item.path;
			if (shelfThumbs[path] !== undefined || shelfThumbPending.current.has(path)) continue;
			shelfThumbPending.current.add(path);
			// The item may be removed while this is in flight; don't resurrect
			// a stale cache entry.
			const storeThumb = (preview: ShelfPreview) =>
				setShelfThumbs((prev) => {
					if (!shelfItemsRef.current.some((i) => i.path === path)) return prev;
					return { ...prev, [path]: preview };
				});
			invoke<ShelfPreview>("shelf_thumbnail", { path })
				.then(storeThumb)
				.catch(() => storeThumb({ thumb: null, text: null, folder: false }))
				.finally(() => shelfThumbPending.current.delete(path));
		}
	}, [shelfItems, shelfThumbs]);

	// Drop cached thumbnails for items that left the shelf so the cache cannot
	// grow without bound over a long session (each entry is a data URI).
	useEffect(() => {
		const current = new Set(shelfItems.filter((i) => i.path).map((i) => i.path as string));
		setShelfThumbs((prev) => {
			const keys = Object.keys(prev);
			if (keys.every((k) => current.has(k))) return prev;
			const next: Record<string, ShelfPreview> = {};
			for (const k of keys) {
				if (current.has(k)) next[k] = prev[k];
			}
			return next;
		});
	}, [shelfItems]);

	// Native drag preview for items without a thumbnail.
	const [shelfDragIcon, setShelfDragIcon] = useState<string | null>(null);
	useEffect(() => {
		invoke<string | null>("shelf_drag_icon")
			.then(setShelfDragIcon)
			.catch(() => {});
	}, []);

	// Picking a file back up is a drag-out gesture: press, move past a small
	// threshold, and the OS takes over the drag. A press without movement is a
	// plain click that opens the file (or copies text items).
	const shelfPointerRef = useRef<{ id: string; x: number; y: number; dragging: boolean } | null>(
		null
	);
	// Timestamp of the last drop onto the notch. A drop recorded during our
	// own drag-out means the item came back to the notch (pointer still over
	// it), which decides whether the drag cleanup clears the hover flags.
	const shelfSelfDropAtRef = useRef(0);
	// True while our own drag-out is running, so the drag-enter we receive when
	// it starts over the notch does not flash the hover outline or re-open it.
	const shelfSelfDragRef = useRef(false);
	const handleShelfPointerDown = (e: React.PointerEvent<HTMLDivElement>, item: ShelfItem) => {
		if (e.button !== 0) return;
		// Text items have no native drag-out; a click copies them.
		if (item.type !== "file" || !item.path) return;
		// Its buttons must keep receiving their own click; capturing the
		// pointer on the tile would retarget it.
		if ((e.target as HTMLElement).closest("button")) return;
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		shelfPointerRef.current = { id: item.id, x: e.clientX, y: e.clientY, dragging: false };
	};
	const handleShelfPointerMove = (e: React.PointerEvent<HTMLDivElement>, item: ShelfItem) => {
		const st = shelfPointerRef.current;
		if (!st || st.id !== item.id || st.dragging) return;
		if (Math.hypot(e.clientX - st.x, e.clientY - st.y) < 6) return;
		if (!item.path) return;
		const path = item.path;
		const icon = shelfThumbs[path]?.thumb ?? shelfDragIcon;
		if (!icon) return;
		st.dragging = true;
		// Picking an item up is a deliberate act; don't let the post-drop
		// auto-close fire mid-drag.
		clearShelfCollapse();
		shelfSelfDragRef.current = true;
		const dragStartedAt = Date.now();
		dragOut(path, icon)
			.catch((err) => console.error("[shelf] drag out failed:", path, err))
			.finally(() => {
				shelfSelfDragRef.current = false;
				// A drop recorded during this drag means it landed back on the
				// notch, so the pointer is still over it. Otherwise the native
				// drag owned the pointer and the webview never saw it leave —
				// release the hover state (flags AND the resting mode) or the
				// shelf panel stays expanded. The command also makes the
				// backend re-evaluate its edge-hover state immediately.
				const droppedOnSelf = shelfSelfDropAtRef.current >= dragStartedAt;
				if (!droppedOnSelf) {
					releaseNotchHover();
					invoke("set_notch_hovered", { hovered: false }).catch(() => {});
				}
			});
	};
	const handleShelfTileClick = (e: React.MouseEvent<HTMLDivElement>, item: ShelfItem) => {
		e.stopPropagation();
		const st = shelfPointerRef.current;
		shelfPointerRef.current = null;
		// Only this tile's own drag suppresses the click; a stale flag from a
		// previous tile's drag-out must not swallow it.
		if (st && st.id === item.id && st.dragging) return;
		if (shelfActionsEnabled && e.ctrlKey && item.path) {
			setShelfPicked((picked) =>
				picked.includes(item.id) ? picked.filter((id) => id !== item.id) : [...picked, item.id]
			);
			return;
		}
		openShelfItem(item);
	};

	// Wheel scrolling for the shelf strip: ease towards a target instead of
	// jumping, so wheel and trackpad input both feel fluid.
	const shelfScrollTargetRef = useRef<number | null>(null);
	const shelfGridRef = useRef<HTMLDivElement>(null);
	// Whether the shelf row overflows, so it gets room for its scrollbar.
	const [shelfOverflowing, setShelfOverflowing] = useState(false);
	// Measured against the open shelf's width (380px minus its 14px side
	// padding) rather than the live one, which is still growing while the
	// notch animates open. A removed tile stays in the row until its exit
	// animation ends, so the row is measured again then.
	const measureShelfOverflow = useCallback(() => {
		const el = shelfGridRef.current;
		setShelfOverflowing(!!el && el.scrollWidth > 380 - 28 + 1);
	}, []);
	useLayoutEffect(measureShelfOverflow, [shelfItems, bloomMode, measureShelfOverflow]);
	const shelfScrollRafRef = useRef<number | null>(null);
	// The wheel scrolls the row from anywhere over the shelf view, not just
	// over the tiles. Mice that report lines instead of pixels are scaled up.
	const handleShelfWheel = (e: React.WheelEvent<HTMLDivElement>) => {
		const el = shelfGridRef.current;
		if (!el) return;
		const max = el.scrollWidth - el.clientWidth;
		if (max <= 0) return;
		const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? el.clientWidth : 1;
		const base = shelfScrollTargetRef.current ?? el.scrollLeft;
		shelfScrollTargetRef.current = Math.max(0, Math.min(max, base + (e.deltaY + e.deltaX) * unit));
		if (shelfScrollRafRef.current !== null) return;
		const step = () => {
			const target = shelfScrollTargetRef.current;
			if (target === null) {
				shelfScrollRafRef.current = null;
				return;
			}
			const diff = target - el.scrollLeft;
			if (Math.abs(diff) < 0.5) {
				el.scrollLeft = target;
				shelfScrollTargetRef.current = null;
				shelfScrollRafRef.current = null;
				return;
			}
			const before = el.scrollLeft;
			el.scrollLeft += diff * 0.22;
			// At fractional display scales a small step can round back to the
			// same position; finish the move instead of stalling short of it.
			if (el.scrollLeft === before) {
				el.scrollLeft = target;
				shelfScrollTargetRef.current = null;
				shelfScrollRafRef.current = null;
				return;
			}
			shelfScrollRafRef.current = requestAnimationFrame(step);
		};
		shelfScrollRafRef.current = requestAnimationFrame(step);
	};

	// The shelf closes itself shortly after a drop so the notch does not stay
	// expanded. Hovering it cancels the timer; leaving collapses it.
	const shelfCollapseTimer = useRef<number | null>(null);
	// What the collapsed notch shows (see collapsedMode). Refs let the drop
	// listener and the backend pointer-left event, both mounted once, act on
	// the current state.
	const restingModeRef = useRef<BloomMode>("status");
	const bloomModeRef = useRef<BloomMode>("status");
	const rememberPanelRef = useRef<(panel: NotchPanel) => void>(() => {});
	const notchPinnedRef = useRef(false);
	const releaseDeferredRef = useRef(false);

	// Shared hover-release, called on DOM hover end and when the backend
	// reports the pointer left the (now click-through) notch window. Closes an
	// open notch, remembering its panel, and returns to the resting mode.
	const releaseNotchHover = () => {
		// The search closes by itself: Esc, its shortcut, another window.
		if (bloomModeRef.current === "search") {
			setIsNotchHovered(false);
			return;
		}
		// So does what was opened with the keyboard: the pointer only passed by.
		if (keyboardInRef.current) {
			setIsNotchHovered(false);
			return;
		}
		// A view being typed into (a Wi-Fi password) keeps the notch open; the
		// release happens once it lets go, if the pointer is still away.
		if (notchPinnedRef.current) {
			releaseDeferredRef.current = true;
			return;
		}
		setAgentSessionsExpanded(false);
		setIsHovered(false);
		setIsNotchHovered(false);
		if (isOpenRef.current) {
			const panel = asNotchPanel(bloomModeRef.current);
			if (panel && rememberPanelEnabledRef.current) rememberPanelRef.current(panel);
			setIsOpen(false);
			// A field typed in had the keyboard, which would stay here, unseen.
			if (document.hasFocus())
				invoke("search_focus", { active: false, restore: true }).catch(console.error);
		}
		setBloomMode((prev) =>
			prev === "announcement" || prev === "device" ? prev : restingModeRef.current
		);
	};

	/** Closed on purpose, whoever holds it. */
	const foldNotch = () => {
		const hadKeyboard = keyboardInRef.current && !isOpenRef.current;
		keyboardInRef.current = false;
		setKeyboardIn(false);
		notchPinnedRef.current = false;
		releaseDeferredRef.current = false;
		// Open, it gives the keyboard back by itself.
		if (hadKeyboard) invoke("search_focus", { active: false, restore: true }).catch(console.error);
		releaseNotchHover();
	};

	const clearShelfCollapse = () => {
		if (shelfCollapseTimer.current !== null) {
			window.clearTimeout(shelfCollapseTimer.current);
			shelfCollapseTimer.current = null;
		}
	};

	const collapseShelfSoon = (delay = 1800) => {
		clearShelfCollapse();
		shelfCollapseTimer.current = window.setTimeout(() => {
			shelfCollapseTimer.current = null;
			if (bloomModeRef.current !== "shelf") return;
			setIsOpen(false);
			// The pointer is not over it, or it would have called this off.
			setIsHovered(false);
			setBloomMode(restingModeRef.current);
		}, delay);
	};

	// Reads refs and updates functionally: openShelfItem calls this after an
	// await, when the render's shelfItems may miss items dropped meanwhile.
	const removeShelfItem = (id: string) => {
		const next = shelfItemsRef.current.filter((i) => i.id !== id);
		setShelfItems((prev) => prev.filter((i) => i.id !== id));
		if (next.length === 0 && bloomModeRef.current === "shelf") {
			// Nothing left to show: an open notch moves to the remembered panel,
			// a closed one to its resting mode, instead of an empty shelf.
			clearShelfCollapse();
			setBloomMode(isOpenRef.current ? openingPanel() : restingModeRef.current);
		}
	};

	// A text is only here: taking it away can be undone for a while.
	const shelfRemoval = useUndoableRemoval((ids) => ids.forEach(removeShelfItem));
	const shelfShown = shelfItems.filter(({ id }) => !shelfRemoval.removing.includes(id));
	useFlip(shelfGridRef, ".shelf-tile", [shelfShown.map(({ id }) => id).join()]);

	// A full shelf never evicts silently: whatever fits is added and the rest
	// is reported. Reads through a ref so the drop listener (mounted once) sees
	// the current list.
	const shelfItemsRef = useRef<ShelfItem[]>(shelfItems);
	shelfItemsRef.current = shelfItems;
	// Tiles that were just added get an entrance animation; ones restored when
	// the panel reopens do not (the panel itself already fades in).
	const shelfNewIdsRef = useRef<Set<string>>(new Set());
	const markShelfNew = (ids: string[]) => {
		for (const id of ids) shelfNewIdsRef.current.add(id);
		window.setTimeout(() => {
			for (const id of ids) shelfNewIdsRef.current.delete(id);
		}, 900);
	};
	const [shelfNotice, setShelfNotice] = useState<string | null>(null);
	const shelfNoticeTimer = useRef<number | null>(null);
	const showShelfNotice = (message: string) => {
		setShelfNotice(message);
		if (shelfNoticeTimer.current !== null) window.clearTimeout(shelfNoticeTimer.current);
		shelfNoticeTimer.current = window.setTimeout(() => {
			shelfNoticeTimer.current = null;
			setShelfNotice(null);
		}, 2600);
	};

	const addShelfItems = (paths: string[]) => {
		if (paths.length === 0) return;
		const prev = shelfItemsRef.current;
		const existing = new Set(prev.filter((i) => i.path).map((i) => i.path));
		const fresh: ShelfItem[] = [];
		for (const p of paths) {
			if (existing.has(p)) continue;
			existing.add(p);
			fresh.push({
				id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
				type: "file",
				name: p.split("\\").pop()?.split("/").pop() || p,
				path: p,
				timestamp: Date.now()
			});
		}
		if (fresh.length === 0) return;

		const room = Math.max(0, SHELF_MAX_ITEMS - prev.length);
		if (room === 0) {
			showShelfNotice(
				t("ui.app.shelfIsFullShelfMaxItemsRemoveAnItemFirst", { SHELF_MAX_ITEMS: SHELF_MAX_ITEMS })
			);
			return;
		}
		if (fresh.length > room) {
			showShelfNotice(
				t("ui.app.shelfIsFullAddedRoomOfValue2Items", { room: room, value2: fresh.length })
			);
		}
		const added = fresh.slice(0, room);
		markShelfNew(added.map((i) => i.id));
		setShelfItems([...added, ...prev]);
	};

	const addShelfText = (text: string) => {
		const prev = shelfItemsRef.current;
		if (prev.some((i) => i.type === "text" && i.text === text)) return;
		if (prev.length >= SHELF_MAX_ITEMS) {
			showShelfNotice(
				t("ui.app.shelfIsFullShelfMaxItemsRemoveAnItemFirst", { SHELF_MAX_ITEMS: SHELF_MAX_ITEMS })
			);
			return;
		}
		const item: ShelfItem = {
			id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			type: "text",
			name: text.trim().replace(/\s+/g, " ").slice(0, 48),
			text,
			timestamp: Date.now()
		};
		markShelfNew([item.id]);
		setShelfItems([item, ...prev]);
	};

	// What can be done with the files: with the ones chosen (Ctrl+click), or with all.
	const [shelfPicked, setShelfPicked] = useState<string[]>([]);
	const [shelfConverting, setShelfConverting] = useState(false);
	const [shelfBusy, setShelfBusy] = useState(false);
	const shelfFiles = shelfShown.filter(({ path }) => path);
	const shelfChosen = shelfFiles.filter(({ id }) => shelfPicked.includes(id));
	const shelfPaths = (shelfChosen.length ? shelfChosen : shelfFiles).map(({ path }) => path!);
	const shelfImages = shelfPaths.filter((path) => SHELF_IMAGE.test(path));
	const shelfBarShown = shelfActionsEnabled && shelfFiles.length > 0;
	const actOnShelf = async (act: () => Promise<string | void>) => {
		setShelfBusy(true);
		try {
			const done = await act();
			if (done) showShelfNotice(done);
		} catch (error) {
			console.error("[shelf] action failed:", error);
			showShelfNotice(
				t(
					String(error).includes("2 MB")
						? "wire3c.island.shelf.tooLarge"
						: "wire3c.island.shelf.failed"
				)
			);
		} finally {
			setShelfBusy(false);
		}
	};
	const zipShelf = () =>
		actOnShelf(async () => {
			addShelfItems([await invoke<string>("shelf_zip_files", { paths: shelfPaths })]);
		});
	/** Without a format, each one keeps its own and loses what the camera wrote in it. */
	const convertShelf = (format?: "png" | "jpg" | "webp") =>
		actOnShelf(async () => {
			setShelfConverting(false);
			const made: string[] = [];
			for (const path of shelfImages) {
				const own = path.split(".").pop()!.toLowerCase().replace("jpeg", "jpg");
				made.push(
					await invoke<string>("shelf_convert_image", {
						path,
						format: format ?? own,
						maxDim: null,
						stripExif: !format
					})
				);
			}
			addShelfItems(made);
		});
	const hashShelf = () =>
		actOnShelf(async () => {
			const lines: string[] = [];
			for (const path of shelfPaths) {
				const hash = await invoke<string>("shelf_file_hash", { path });
				lines.push(shelfPaths.length > 1 ? `${hash}  ${path.split("\\").pop()}` : hash);
			}
			await writeText(lines.join("\n"));
			return t("ui.app.copiedToClipboard");
		});
	const base64Shelf = () =>
		actOnShelf(async () => {
			await writeText(await invoke<string>("shelf_file_base64", { path: shelfPaths[0] }));
			return t("ui.app.copiedToClipboard");
		});
	const shareShelf = () =>
		actOnShelf(() => invoke<void>("share_shelf_files", { paths: shelfPaths }));

	// Files open in their default app; text items are copied to the clipboard
	// so they can be pasted anywhere. A file that no longer exists is reported
	// and dropped from the shelf.
	const openShelfItem = (item: ShelfItem) => {
		if (item.type === "text") {
			if (!item.text) return;
			writeText(item.text)
				.then(() => showShelfNotice(t("ui.app.copiedToClipboard")))
				.catch((e) => console.error("[shelf] copy failed:", e));
			return;
		}
		if (item.path) {
			const path = item.path;
			invoke("shelf_open", { path }).catch(async (e) => {
				console.error("[shelf] open failed:", path, e);
				// Only a confirmed-missing file leaves the shelf; a transient
				// failure (e.g. no association) must not remove it.
				const alive = await invoke<string[]>("shelf_prune", { paths: [path] }).catch(() => null);
				if (alive && alive.length === 0) {
					showShelfNotice(t("ui.app.fileNoLongerExistsRemovedFromShelf"));
					removeShelfItem(item.id);
				} else {
					showShelfNotice(t("ui.app.couldnTOpenTheFile"));
				}
			});
		}
	};

	// Shelf drag-and-drop plumbing. The backend registers its own OLE drop
	// target (src-tauri/src/shelf.rs) because wry's target can go stale when
	// WebView2 recreates its render child; it emits the shelf-drag-* events
	// below. Drag-enter switches to the shelf panel (restoring the previous
	// mode on cancel); drop stashes the real file paths.
	const [isDragHovering, setIsDragHovering] = useState(false);
	const shelfPrevModeRef = useRef<BloomMode>("status");
	const shelfPrevOpenRef = useRef(false);
	const shelfDragActiveRef = useRef(false);
	/** It came out by itself and nobody has touched it yet. */
	const shelfPeekRef = useRef(false);
	useEffect(() => {
		if (bloomMode !== "shelf") shelfPeekRef.current = false;
	}, [bloomMode]);
	useEffect(() => {
		let unlisteners: (() => void)[] = [];
		let cancelled = false;

		const enter = (event: { payload: { paths?: string[]; text?: string } }) => {
			// Our own drag-out starts with the cursor over the notch; ignore
			// the enter it causes instead of flashing the hover state.
			if (shelfSelfDragRef.current) return;
			console.info("[shelf] drag-enter:", event.payload.paths ?? event.payload.text);
			setIsDragHovering(true);
			// It may have come out by itself (`shelf-shake-peek`) for these files.
			clearShelfCollapse();
			const prev = bloomModeRef.current;
			if (prev === "announcement" || prev === "annotate" || prev === "shelf") return;
			shelfPrevModeRef.current = prev;
			shelfPrevOpenRef.current = isOpenRef.current;
			shelfDragActiveRef.current = true;
			setIsOpen(true);
			setBloomMode("shelf");
		};
		const leave = () => {
			setIsDragHovering(false);
			if (shelfDragActiveRef.current) {
				shelfDragActiveRef.current = false;
				if (bloomModeRef.current === "shelf") {
					setIsOpen(shelfPrevOpenRef.current);
					setBloomMode(shelfPrevModeRef.current);
				}
			} else if (shelfPeekRef.current) collapseShelfSoon();
		};
		const drop = (event: { payload: { paths?: string[]; text?: string } }) => {
			setIsDragHovering(false);
			shelfDragActiveRef.current = false;
			shelfSelfDropAtRef.current = Date.now();
			const paths = event.payload.paths ?? [];
			const text = event.payload.text;
			console.info("[shelf] drop:", paths.length > 0 ? paths : text);
			if (paths.length === 0 && !text) return;
			if (paths.length > 0) addShelfItems(paths);
			if (text) addShelfText(text);
			if (bloomModeRef.current !== "announcement" && bloomModeRef.current !== "annotate") {
				setIsOpen(true);
				setBloomMode("shelf");
			}
			collapseShelfSoon();
		};
		/** The pointer was shaken with something held: the shelf looks out and leaves. */
		const peek = () => {
			const mode = bloomModeRef.current;
			if (isOpenRef.current || turnedOffRef.current || cardOpenRef.current) return;
			if (mode !== "status" && mode !== "music") return;
			shelfPeekRef.current = true;
			setIsHovered(true);
			setIsOpen(true);
			setBloomMode("shelf");
			collapseShelfSoon(SHAKE_PEEK_MS);
		};

		Promise.all([
			listen<{ paths?: string[]; text?: string }>("shelf-drag-enter", enter),
			listen("shelf-drag-leave", leave),
			listen<{ paths?: string[]; text?: string }>("shelf-drag-drop", drop),
			listen("shelf-shake-peek", peek)
		])
			.then((fns) => {
				if (cancelled) {
					fns.forEach((fn) => fn());
				} else {
					unlisteners = fns;
				}
			})
			.catch((e) => console.error("[shelf] drag-drop listener failed:", e));

		invoke("setup_shelf_drop").catch((e) => console.error("[shelf] drop target setup failed:", e));

		return () => {
			cancelled = true;
			unlisteners.forEach((fn) => fn());
		};
	}, []);

	// Open the notch on an unseen announcement; stays open until dismissed.
	useEffect(() => {
		if (!announcement || announcementDismissed) return;
		// Focus mode keeps it pending: it shows once the mode is turned off.
		if (quiet) return;
		if (announcementShownRef.current === announcement.id) return;
		announcementShownRef.current = announcement.id;
		setBloomMode("announcement");
		if (effectiveNotchMode === "peek") triggerEventPeek(6000);
	}, [announcement, announcementDismissed, quiet, effectiveNotchMode, triggerEventPeek]);

	// Leave the announcement view once it is dismissed (or gone).
	useEffect(() => {
		if (bloomMode === "announcement" && (!announcement || announcementDismissed)) {
			setBloomMode(mediaInfo.has_media && isPlaying ? "music" : "status");
		}
	}, [bloomMode, announcement, announcementDismissed, mediaInfo.has_media, isPlaying]);

	// Window height is now kept constant to prevent rendering layout lag and sharp corners

	const lastScrollTime = useRef(0);
	const volumeWheel = useRef({ at: 0, travel: 0, rest: 0 });
	const wheelsVolume = wheelMode === "volume" && !isOpen && bloomMode !== "announcement";
	/** The closed Island as a volume wheel, once the turn is long enough to be meant. */
	const turnVolume = (deltaY: number) => {
		const wheel = volumeWheel.current;
		const now = Date.now();
		if (now - wheel.at > 400) Object.assign(wheel, { travel: 0, rest: 0 });
		wheel.at = now;
		wheel.travel += Math.abs(deltaY);
		if (wheel.travel < WHEEL_START) return;
		const [steps, rest] = wheelSteps(wheel.rest, deltaY);
		wheel.rest = rest;
		if (!steps) return;
		// Muted it reads 0: going up brings back the level it had.
		if (isMuted && steps > 0 && volume > 0) return toggleVolumeLevel();
		const level = Math.round(volumeLevel.current.now) + steps * 2;
		if (!isMuted) handleVolumeChange(Math.min(100, Math.max(0, level)) / 100);
	};
	const [swipe] = useState(() => createSwipe());
	/** What is under the pointer has its own use for a wheel or a finger. */
	const movesByItself = (target: HTMLElement) =>
		bloomMode === "search" ||
		bloomMode === "look" ||
		bloomMode === "annotate" ||
		cardOnScreen ||
		target.closest(".calendar-container") ||
		target.closest(".timer-column") ||
		target.closest(".shelf-content") ||
		target.closest(".prompter-view") ||
		target.closest(".qp-list");
	const goSideways = (step: 1 | -1) => {
		if (!swipeMedia || !isMusicMode) cycleBloomMode((step * flow()) as 1 | -1);
		else if (step > 0) animateNext();
		else animatePrev();
	};
	const [touchSwipe] = useState(createTouchSwipe);
	const onTouchMove = (e: React.PointerEvent) => {
		const step = touchSwipe.move(e);
		if (step) goSideways(step);
	};
	useEffect(watchTouch, []);
	const handleWheel = (e: React.WheelEvent) => {
		if (movesByItself(e.target as HTMLElement)) return;
		// Two fingers sideways, or a tilted wheel: one step per gesture, not one per event.
		if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			const step = swipe(e.deltaX);
			if (step) goSideways(step);
			return;
		}
		if (wheelsVolume) return turnVolume(e.deltaY);

		const now = Date.now();
		if (now - lastScrollTime.current < 250) return;

		if (Math.abs(e.deltaY) < 5) return; // Ignore tiny movements

		if (cycleBloomMode(e.deltaY > 0 ? 1 : -1)) lastScrollTime.current = now;
	};

	function panelEnabled(panel: NotchPanel) {
		if (panel === "calendar") return settingsCalendarEnabled;
		if (panel === "command-center") return settingsControlsPanelEnabled;
		if (panel === "system") return settingsSystemPanelEnabled;
		if (panel === "notes") return settingsNotesPanelEnabled;
		if (panel === "clipboard") return settingsClipboardPanelEnabled;
		if (panel === "weather") return weatherPanelEnabled;
		if (panel === "mirror") return mirrorEnabled;
		if (panel === "ambient") return ambientEnabled;
		if (panel === "prompter") return prompterEnabled;
		if (panel === "voice") return voiceEnabled;
		return settingsDevicesPanelEnabled;
	}

	// Settings keeps at least one panel on; if a hand-edited settings file turns
	// them all off, Controls stays so the open notch is never empty.
	function panelAvailable(panel: NotchPanel) {
		if (!NOTCH_PANELS.some(panelEnabled)) return panel === "command-center";
		return panelEnabled(panel);
	}

	// Wheel and swipe navigate panels, even from a collapsed live activity.
	// Music and shelf remain entry points through their activity affordances.
	const cycleBloomMode = (direction: 1 | -1) => {
		if (bloomMode === "announcement") return false;
		const panels = NOTCH_PANELS.filter(panelAvailable);
		const currentIndex = panels.indexOf(bloomMode as NotchPanel);
		const nextMode =
			currentIndex === -1
				? openingPanel()
				: panels[(currentIndex + direction + panels.length) % panels.length];
		setDeviceAlert(null);
		// A wheel may be the first interaction with a live activity whose hover
		// handler intentionally stays quiet. Opening a panel still needs the
		// hovered status strip, the same as a click-opened panel.
		setIsHovered(true);
		setIsOpen(true);
		setBloomMode(nextMode);
		return true;
	};

	// Arrows and wheel both stay within panels once one is open.
	const cyclePanel = (direction: 1 | -1) => {
		const panels = NOTCH_PANELS.filter(panelAvailable);
		const index = panels.indexOf(bloomMode as NotchPanel);
		if (index === -1 || panels.length < 2) return;
		setBloomMode(panels[(index + direction + panels.length) % panels.length]);
	};

	// Timer state
	const timerSet = useTimerSet();
	const [isTimerRunning, setIsTimerRunning] = useState(false);
	const [isTimerFinished, setIsTimerFinished] = useState(false);
	const [isEditingTimer, setIsEditingTimer] = useState(false);
	const [timerEditDigits, setTimerEditDigits] = useState("");
	// null = manual timer; otherwise the Pomodoro cycle is driving the timer.
	const [pomodoro, setPomodoro] = useState<PomodoroState | null>(null);
	const [lastDurationSeconds, setLastDurationSeconds] = useState(() => {
		const stored = parseInt(localStorage.getItem("bloom-timer-last-duration") || "", 10);
		return Number.isFinite(stored) && stored > 0 ? stored : 25 * 60;
	});
	const timerInputRef = useRef<HTMLInputElement>(null);
	const timerEditActiveRef = useRef(false);
	const prevTimerFinishedRef = useRef(false);

	const startTimer = (seconds: number) => {
		// Unlock audio here (user gesture) so the completion chime can play later.
		getTimerChimeCtx();
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		setPomodoro(null);
		timerClock.set(seconds);
		setLastDurationSeconds(seconds);
		localStorage.setItem("bloom-timer-last-duration", String(seconds));
		setIsTimerRunning(true);
		setIsTimerFinished(false);
	};

	// Pomodoro starts a fresh work round; it leaves the manual "last duration" alone.
	const startPomodoro = () => {
		getTimerChimeCtx();
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		setPomodoro({ phase: "work", round: 1 });
		timerClock.set(PHASE_SECONDS.work);
		setIsTimerRunning(true);
		setIsTimerFinished(false);
	};

	const resetTimer = () => {
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		setPomodoro(null);
		setIsTimerRunning(false);
		timerClock.set(0);
		setIsTimerFinished(false);
	};

	// The timer's controls live in the calendar panel, so it needs both settings.
	const timerOn = settingsTimerEnabled && settingsCalendarEnabled;

	// Turning the timer (or the calendar panel) off stops it and clears its state.
	useEffect(() => {
		if (!timerOn) resetTimer();
	}, [timerOn]);

	// Idle/finished play restarts the last duration; paused play resumes.
	const handlePrimaryTimerAction = () => {
		if (isEditingTimer) {
			commitTimerEdit(true);
		} else if (isTimerRunning) {
			setIsTimerRunning(false);
		} else if (timerSet) {
			getTimerChimeCtx();
			setIsTimerRunning(true);
		} else if (isTimerFinished && pomodoro) {
			// Pomodoro phase done: the tap moves on to the next phase and starts it.
			const next = advancePomodoro(pomodoro);
			getTimerChimeCtx();
			setPomodoro(next.state);
			timerClock.set(next.seconds);
			setIsTimerFinished(false);
			setIsTimerRunning(true);
		} else {
			startTimer(lastDurationSeconds);
		}
	};

	// Keep raw digits in the input; the clock adds the colon without moving the caret.
	const beginTimerEdit = () => {
		if (isTimerRunning || isEditingTimer) return;
		if (isTimerFinished) resetTimer();
		const base = timerClock.get() || lastDurationSeconds;
		setTimerEditDigits(timerSecondsToDigits(base));
		timerEditActiveRef.current = true;
		setIsEditingTimer(true);
	};

	const commitTimerEdit = (start: boolean) => {
		if (!timerEditActiveRef.current) return;
		const total = timerDigitsToSeconds(timerEditDigits);
		if (total === null && start) {
			timerInputRef.current?.focus();
			return;
		}
		timerEditActiveRef.current = false;
		setIsEditingTimer(false);
		if (total === null) return;
		const base = timerClock.get() || lastDurationSeconds;
		// A tap that changes nothing (e.g. paused timer) must not reset the state.
		if (!start && total === base) return;
		localStorage.setItem("bloom-timer-last-duration", String(total));
		setLastDurationSeconds(total);
		setPomodoro(null);
		timerClock.set(total);
		setIsTimerRunning(start);
		setIsTimerFinished(false);
		if (start) getTimerChimeCtx();
	};

	useEffect(() => {
		if (isEditingTimer) {
			// The notch uses WS_EX_NOACTIVATE: DOM focus alone cannot receive typing.
			let cancelled = false;
			void getCurrentWebviewWindow()
				.setFocus()
				.then(() => {
					if (cancelled) return;
					timerInputRef.current?.focus();
					timerInputRef.current?.select();
				})
				.catch(console.error);
			return () => {
				cancelled = true;
			};
		}
	}, [isEditingTimer]);

	const timerEditValid = timerDigitsToSeconds(timerEditDigits) !== null;

	const timerState: "idle" | "running" | "paused" | "finished" = isEditingTimer
		? "idle"
		: isTimerFinished
			? "finished"
			: isTimerRunning
				? "running"
				: timerSet
					? "paused"
					: "idle";
	const primaryTimerLabel = t(
		timerButtonLabelKey({
			running: isTimerRunning,
			seconds: timerSet ? 1 : 0,
			finished: isTimerFinished,
			pomodoro: !!pomodoro
		})
	);
	useEffect(() => {
		if (!isTimerRunning) return;
		// Subtract the seconds that actually passed, not one per tick: a late
		// interval or a sleeping PC must not leave the countdown behind.
		let lastTick = Date.now();
		const timer = setInterval(() => {
			const elapsed = Math.round((Date.now() - lastTick) / 1000);
			if (elapsed <= 0) return;
			lastTick += elapsed * 1000;
			timerClock.set(Math.max(0, timerClock.get() - elapsed));
			if (timerClock.get() > 0) return;
			setIsTimerRunning(false);
			setIsTimerFinished(true);
		}, 1000);
		return () => clearInterval(timer);
	}, [isTimerRunning]);

	// Completion moment: chime once and reveal the notch in peek mode.
	useEffect(() => {
		const finished = timerOn && isTimerFinished;
		if (finished && !prevTimerFinishedRef.current) {
			if (settingsTimerSoundEnabled) playTimerChime();
			if (effectiveNotchMode === "peek") triggerEventPeek(6000, true);
			if (gardenEnabled && pomodoro?.phase === "work") setGardenLog(recordFlower());
		}
		prevTimerFinishedRef.current = finished;
	}, [
		isTimerFinished,
		timerOn,
		settingsTimerSoundEnabled,
		effectiveNotchMode,
		triggerEventPeek,
		gardenEnabled,
		pomodoro
	]);

	// Every block of work grows a flower.
	const [gardenLog, setGardenLog] = useState(readGarden);
	const working = pomodoro?.phase === "work";
	/** What the flower of this block of work has grown. */
	const growing = (draw: (progress: number) => React.ReactNode) => (
		<TimerShare total={working ? PHASE_SECONDS.work : 0}>
			{(share) => draw(working && isTimerFinished ? 1 : share)}
		</TimerShare>
	);
	const flowerSeed = () => {
		const today = dayKey(new Date());
		const grown = gardenLog[today] ?? 0;
		return `${today}:${isTimerFinished ? Math.max(grown - 1, 0) : grown}`;
	};

	// The sound goes on with its panel closed: it is the Island that tells it when to
	// lower for the music, and when a block of work starts and ends.
	useEffect(() => {
		if (ambientEnabled)
			ambient.follow({ ducked: isPlaying, focusRunning: isTimerRunning && working });
	}, [ambientEnabled, isPlaying, isTimerRunning, working]);
	useEffect(() => {
		if (!ambientEnabled) ambient.setPlaying(false);
	}, [ambientEnabled]);

	const lastTrackRef = useRef<string | null>(null);
	const lastPlayingRef = useRef<boolean>(false);
	const [musicActivityVisible, setMusicActivityVisible] = useState(false);

	// Keep a paused media session visible briefly so it can be resumed, then
	// clear its compact activity even if Windows retains the media session.
	useEffect(() => {
		if (!settingsMusicModeEnabled || !mediaInfo.has_media) {
			setMusicActivityVisible(false);
			return;
		}
		setMusicActivityVisible(true);
		if (isPlaying) return;
		const timeout = window.setTimeout(() => setMusicActivityVisible(false), 5000);
		return () => window.clearTimeout(timeout);
	}, [settingsMusicModeEnabled, mediaInfo.has_media, isPlaying]);

	// Like the Dynamic Island, the collapsed notch shows one live activity at a
	// time. Music fades a few seconds after playback stops. A set timer
	// (running, paused or just finished) takes the pill, and music then moves to
	// its own bubble beside it.
	// Its last second is gone a moment before it says it finished.
	const timerActive = timerOn && (timerSet || isTimerRunning || isTimerFinished);
	const musicActivity =
		settingsMusicModeEnabled &&
		settingsMusicCompactNotch &&
		mediaInfo.has_media &&
		musicActivityVisible;
	// A meeting about to start takes the pill too; one still far only shows without music.
	const meeting = useNextMeeting(useFlag("bloom-notch-next-meeting", true) && isNotch);
	const meetingSoon = meeting?.soon ?? false;
	const soonId = meetingSoon ? meeting?.event.id : undefined;
	useEffect(() => {
		if (soonId !== undefined && effectiveNotchMode === "peek") triggerEventPeek(6000);
	}, [soonId, effectiveNotchMode, triggerEventPeek]);
	const pillTaken = timerActive || !!agentAlert || meetingSoon;
	// In two pills, the music has its own.
	const collapsedMode = musicActivity && !pillTaken && !split ? "music" : "status";
	const showMusicBubble =
		musicActivity && pillTaken && !split && !isOpen && isVisible && !isHidden;
	const showShelfBubble =
		shelfShown.length > 0 && !isOpen && isVisible && !isHidden && bloomMode !== "announcement";
	const agentBubbleVisible =
		visibleUnread.length > 0 && !agentSessionsExpanded && !isOpen && isVisible && !isHidden;
	const musicBubbleRevealed = useRegionGatedReveal(
		showMusicBubble,
		appliedRegionSeq,
		sentRegionSeq
	);
	const shelfBubbleRevealed = useRegionGatedReveal(
		showShelfBubble,
		appliedRegionSeq,
		sentRegionSeq
	);
	const agentBubbleRevealed = useRegionGatedReveal(
		agentBubbleVisible,
		appliedRegionSeq,
		sentRegionSeq
	);
	restingModeRef.current = collapsedMode;
	bloomModeRef.current = bloomMode;

	// Downloads and copies (off by default). The backend sends nothing while
	// the setting is off. A finished download shows a notice once, unless
	// focus mode is on.
	const [transfers, setTransfers] = useState<Transfer[]>([]);
	const transfersRef = useRef<Transfer[]>([]);
	const transferNoticeTimerRef = useRef<any>(null);
	useEffect(() => {
		if (windowLabel !== "main") return;
		if (!transfersEnabled) {
			transfersRef.current = [];
			setTransfers([]);
			setTransferNotice(null);
			return;
		}
		const unlisten = listen<TransferUpdate>("transfer-update", ({ payload }) => {
			const { list, finished } = applyTransfer(transfersRef.current, payload, Date.now());
			transfersRef.current = list;
			setTransfers(list);
			if (!finished || !noticeAllowed("transfers", focusModeRef.current)) return;
			setTransferNotice(finished.name);
			triggerEventPeek(4000);
			if (transferNoticeTimerRef.current) clearTimeout(transferNoticeTimerRef.current);
			transferNoticeTimerRef.current = setTimeout(() => setTransferNotice(null), 4000);
		});
		return () => {
			unlisten.then((f) => f());
		};
	}, [windowLabel, transfersEnabled, triggerEventPeek]);
	const showNotice =
		notice !== null &&
		!isOpen &&
		!agentAlert &&
		!agentAlertOnScreen &&
		!deviceAlertOnScreen &&
		!cardOnScreen &&
		(bloomMode === "status" || bloomMode === "music");
	useEffect(() => {
		if (!notice || isNotchHovered) return;
		const timer = setTimeout(() => setNotice(null), notice.ms);
		return () => clearTimeout(timer);
	}, [notice, isNotchHovered]);
	useEffect(() => {
		if (windowLabel !== "main") return;
		const say = (next: Omit<IslandNotice, "id">) => {
			if (focusModeRef.current) return;
			setNotice({ ...next, id: Date.now() });
			triggerEventPeek(next.ms);
		};
		const unlisten = listen<{ title: string; body: string | null }>("cli-notify", ({ payload }) =>
			say({ ...payload, ms: 5000 })
		);
		let active = savedSetting(ACTIVE_PROFILE_KEY) ?? NORMAL_PROFILE_ID;
		const stop = subscribeSetting(ACTIVE_PROFILE_KEY, (value) => {
			const from = active;
			active = value == null ? NORMAL_PROFILE_ID : String(value);
			if (active === from || from === TRIAL_PROFILE_ID || active === TRIAL_PROFILE_ID) return;
			if (savedSetting("bloom-profiles-enabled") !== "true") return;
			const profiles = savedProfiles();
			const [before, now] = [from, active].map((id) => profiles.find((each) => each.id === id));
			say({
				title: t("wire3c.island.profile", {
					name:
						active === NORMAL_PROFILE_ID
							? t("settings.general.profilesNormal")
							: (now?.name ?? active)
				}),
				ms: 2000,
				// Held, or the rule that chose this one would choose it again some seconds later.
				undo: before && (() => void invoke("hold_profile", { id: from }).catch(console.error))
			});
		});
		return () => {
			unlisten.then((f) => f());
			stop();
		};
	}, [windowLabel, triggerEventPeek]);
	const showTransfer =
		transfersEnabled &&
		!showNotice &&
		(transferNotice !== null || transfers.length > 0) &&
		!isOpen &&
		!isHovered &&
		!timerActive &&
		!agentAlert &&
		!agentAlertOnScreen &&
		!deviceAlertOnScreen &&
		!showPowerPulse &&
		!showLowBatteryPulse &&
		!showUpdatePulse &&
		!showCapsPulse &&
		!cardOnScreen &&
		(bloomMode === "status" || bloomMode === "music");

	// A reminder that is due, a screenshot just taken or the greeting of the day
	// hold the collapsed pill as a card, in that order. A notch in use is left
	// alone: they wait.
	const reminders = useReminders(windowLabel === "main" && remindersEnabled);
	const [capture, setCapture] = useState<Capture | null>(null);
	const [greeting, setGreeting] = useState(false);
	/** Of another program, for as long as the card lasts. */
	const [appNotice, setAppNotice] = useState<AppNotification | null>(null);
	const cardFits =
		!isOpen &&
		!announcementOpen &&
		!deviceAlertOnScreen &&
		(bloomMode === "status" || bloomMode === "music");
	const dueReminder = cardFits ? (reminders.due[0] ?? null) : null;
	const shownCapture = cardFits && !dueReminder ? capture : null;
	const shownAppNotice = cardFits && !dueReminder && !shownCapture ? appNotice : null;
	const shownGreeting = cardFits && !dueReminder && !shownCapture && !shownAppNotice && greeting;
	const card = dueReminder
		? REMINDER_CARD
		: shownCapture
			? CAPTURE_CARD
			: shownAppNotice
				? APP_NOTICE_CARD
				: shownGreeting
					? remindersEnabled
						? DAY_REMINDERS_CARD
						: DAY_CARD
					: null;
	const cardOpen = card !== null;
	// The pill keeps the size of the card that is leaving.
	const cardSize = useRef(REMINDER_CARD);
	if (card) cardSize.current = card;
	const cardOpenRef = useRef(cardOpen);
	cardOpenRef.current = cardOpen;
	useLayoutEffect(() => {
		if (cardOpen) setCardOnScreen(true);
	}, [cardOpen]);
	const dueAt = reminders.due[0]?.at ?? 0;
	const rungAt = useRef(0);
	useEffect(() => {
		// The one that was behind another has already rung.
		if (dueAt > rungAt.current && settingsTimerSoundEnabled) playTimerChime();
		rungAt.current = Math.max(rungAt.current, dueAt);
		// The sound setting only matters when a reminder comes due.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [dueAt]);
	useEffect(() => {
		if (windowLabel !== "main") return;
		// The old ones go, but not from the shelf.
		const clean = () => {
			const shelf = shelfItemsRef.current.flatMap((item) => item.path ?? []);
			invoke("clean_captures", { shelf }).catch(console.error);
		};
		clean();
		const unlisten = listen<Capture>("capture-added", ({ payload }) => {
			if (!isOpenRef.current && !turnedOffRef.current) setCapture(payload);
			clean();
		});
		return () => {
			unlisten.then((f) => f());
		};
	}, [windowLabel]);
	// A screenshot leaves by itself, but not from under the pointer.
	useEffect(() => {
		if (!capture || isNotchHovered) return;
		const timer = setTimeout(() => setCapture(null), CAPTURE_CARD_MS);
		return () => clearTimeout(timer);
	}, [capture, isNotchHovered]);
	// Notifications of other programs. The backend forgets the setting: it is told at each start.
	const appNoticesOn = useFlag("bloom-notch-notifications-enabled");
	useEffect(() => {
		if (windowLabel !== "main" || !appNoticesOn) return;
		const unlisten = listen<AppNotification>("app-notification", ({ payload }) => {
			if (!isOpenRef.current && !focusModeRef.current) setAppNotice(payload);
		});
		const ask = (enabled: boolean) =>
			invoke("set_app_notifications_enabled", { enabled }).catch(console.error);
		void ask(true);
		return () => {
			unlisten.then((f) => f());
			setAppNotice(null);
			void ask(false);
		};
	}, [windowLabel, appNoticesOn]);
	useEffect(() => {
		if (!appNotice || isNotchHovered) return;
		const timer = setTimeout(() => setAppNotice(null), APP_NOTICE_MS);
		return () => clearTimeout(timer);
	}, [appNotice, isNotchHovered]);

	// A call, by the program that has the microphone.
	const callsShown = useFlag("bloom-call-indicator");
	const [call, setCall] = useState<CallStatus | null>(null);
	useEffect(() => {
		if (windowLabel !== "main" || !callsShown) return;
		const unlisten = listen<CallStatus>("call-status-changed", ({ payload }) =>
			setCall(payload.active ? payload : null)
		);
		return () => {
			unlisten.then((f) => f());
			setCall(null);
		};
	}, [windowLabel, callsShown]);
	const muteCall = async (muted: boolean) => {
		const mark = (muted: boolean) => setCall((now) => now && { ...now, muted });
		mark(muted);
		try {
			await invoke("set_mic_muted", { muted });
		} catch (error) {
			console.error("Muting the microphone failed:", error);
			mark(!muted);
			setNotice({ id: Date.now(), title: t("island5c.call.failed"), body: null, ms: 4000 });
		}
	};

	// The volume and the brightness, when the overlay asks for them here (`island-unified`).
	const [islandHud, setIslandHud] = useState<IslandHud | null>(null);
	const canShowHud = useRef(false);
	useEffect(() => {
		if (!isNotch) return;
		const unlisten = listen<IslandHud>(ISLAND_HUD_EVENT, ({ payload }) => {
			// Without an answer, the overlay draws its own card.
			if (!canShowHud.current) return;
			setIslandHud(payload);
			void emitTo(payload.from, ISLAND_HUD_SHOWN_EVENT, { hud: payload.hud }).catch(console.error);
		});
		return () => {
			unlisten.then((f) => f());
		};
	}, [isNotch]);
	useEffect(() => {
		if (!islandHud || isNotchHovered) return;
		const timer = setTimeout(() => setIslandHud(null), HUD_MS);
		return () => clearTimeout(timer);
	}, [islandHud, isNotchHovered]);

	const [voiceOn, setVoiceOn] = useState(false);

	// Once a day, as soon as somebody is at the computer and nothing covers the notch.
	const day = useToday();
	const greets =
		windowLabel === "main" &&
		greetingEnabled &&
		isReady &&
		!startupAnimating &&
		isScreenFree &&
		!quiet &&
		cardFits;
	useEffect(() => {
		const today = greetingDay(new Date());
		if (!greets || localStorage.getItem(GREETED_KEY) === today) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let active = true;
		const look = async () => {
			const here = await invoke<boolean>("user_is_here").catch(() => false);
			if (!active) return;
			if (!here) {
				timer = setTimeout(look, 10_000);
				return;
			}
			localStorage.setItem(GREETED_KEY, today);
			setGreeting(true);
		};
		void look();
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [greets, day]);
	useEffect(() => {
		if (!shownGreeting || isNotchHovered) return;
		const timer = setTimeout(() => setGreeting(false), DAY_CARD_MS);
		return () => clearTimeout(timer);
	}, [shownGreeting, isNotchHovered]);
	// Opening the notch answers it: it does not come back afterwards.
	useEffect(() => {
		if (isOpen) setGreeting(false);
	}, [isOpen]);

	// Programs using the microphone or the camera right now.
	const [privacyUse, setPrivacyUse] = useState<PrivacyUse>(NO_PRIVACY_USE);
	useEffect(() => {
		if (windowLabel !== "main" || !privacyEnabled) return;
		let active = true;
		const unlisten = listen<PrivacyUse>("privacy-change", ({ payload }) => setPrivacyUse(payload));
		// Asked once it is listening, so a change in between is not lost.
		unlisten
			.then(() => invoke<PrivacyUse>("get_privacy_use"))
			.then((use) => active && setPrivacyUse(use))
			.catch(console.error);
		return () => {
			active = false;
			unlisten.then((f) => f());
			setPrivacyUse(NO_PRIVACY_USE);
		};
	}, [windowLabel, privacyEnabled]);
	const privacyKind =
		privacyUse.camera.length > 0 ? "camera" : privacyUse.mic.length > 0 ? "mic" : null;

	// A click opens the last-used panel when memory is enabled, otherwise the
	// selected default. If that panel is turned off, the first one that's on.
	const openingPanel = (): NotchPanel => {
		const preferred = rememberPanelEnabled ? (lastPanel ?? defaultPanel) : defaultPanel;
		if (panelAvailable(preferred)) return preferred;
		return NOTCH_PANELS.find(panelAvailable) ?? "command-center";
	};

	// Expands the notch into a panel, or into an activity's own view.
	const openNotch = (view: NotchPanel | "music" | "shelf") => {
		if (bloomMode === "announcement") return;
		// Clicking a live activity skips hover expansion, so enter the same
		// interaction state as opening the ordinary notch.
		setIsHovered(true);
		setDeviceAlert(null);
		setIsOpen(true);
		setBloomMode(view);
	};

	// A file of the shelf looked at, or a screenshot to draw on: they fill the Island.
	const [viewedPath, setViewedPath] = useState("");
	const lookAt = (path: string) => {
		clearShelfCollapse();
		setViewedPath(path);
		setIsHovered(true);
		setIsOpen(true);
		setBloomMode("look");
	};
	const annotate = (path: string) => {
		setCapture(null);
		setViewedPath(path);
		setIsHovered(true);
		setIsOpen(true);
		setBloomMode("annotate");
	};
	const annotating = bloomMode === "annotate";
	// What is drawn would be lost with the pointer passing outside.
	useEffect(() => {
		if (!annotating) return;
		setNotchPinned(true);
		return () => setNotchPinned(false);
		// setNotchPinned never changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [annotating]);
	/** To the shelf; full, the shelf itself says so. Whether there was room. */
	const keepFile = (path: string) => {
		const full = shelfItemsRef.current.length >= SHELF_MAX_ITEMS;
		addShelfItems([path]);
		if (full) openNotch("shelf");
		return !full;
	};

	const [qr, setQr] = useState<QrRequest>({});
	const showQr = (request: QrRequest) => {
		setQr(request);
		setIsHovered(true);
		setIsOpen(true);
		setBloomMode("qr");
	};

	const rememberPanel = (panel: NotchPanel) => {
		if (panel === lastPanel) return;
		setLastPanel(panel);
		saveSetting("bloom-notch-last-panel", panel);
	};
	rememberPanelRef.current = rememberPanel;

	// Called by views that take typed input; see releaseNotchHover.
	const setNotchPinned = useCallback((pinned: boolean) => {
		notchPinnedRef.current = pinned;
		if (!pinned && releaseDeferredRef.current) {
			releaseDeferredRef.current = false;
			releaseNotchHover();
		}
		// releaseNotchHover only touches refs and state setters.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Escape goes one step out: an inner view, its panel, the Island. The fields that are
	// typed in keep theirs.
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			// Its menu has its own keys.
			if (menuRef.current) return;
			const step = escapeStep(e, bloomModeRef.current, isOpenRef.current);
			if (!step) {
				if (e.key === "Escape" && keyboardInRef.current && !isOpenRef.current) foldNotch();
				return;
			}
			e.preventDefault();
			if (step === "back") setBloomMode("command-center");
			else if (step === "fold") foldNotch();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
		// releaseNotchHover only touches refs and state setters.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Win+B. The backend brings the window to the front, and here it learns who had
	// the keyboard before, to give it back.
	useEffect(() => {
		if (windowLabel !== "main") return;
		const unlisten = listen("notch-keyboard-focus", () => {
			if (bloomModeRef.current === "search") return;
			keyboardInRef.current = true;
			setKeyboardIn(true);
			setIsHovered(true);
			invoke("search_focus", { active: true, restore: false })
				.then(() => bloomRef.current?.focus())
				.catch(console.error);
		});
		// Another window took it: nothing to give back.
		const onBlur = () => {
			setMenu(null);
			if (!keyboardInRef.current) return;
			keyboardInRef.current = false;
			setKeyboardIn(false);
			invoke("search_focus", { active: false, restore: false }).catch(console.error);
			if (!bloomRef.current?.matches(":hover")) releaseNotchHover();
		};
		window.addEventListener("blur", onBlur);
		return () => {
			unlisten.then((fn) => fn());
			window.removeEventListener("blur", onBlur);
		};
		// They only touch refs and state setters.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [windowLabel]);

	/** The keys of the Island itself, not of what is inside. */
	const onIslandKey = (e: React.KeyboardEvent) => {
		if (e.target !== e.currentTarget) return;
		const turn = { ArrowRight: 1, ArrowLeft: -1 }[e.key] as 1 | -1 | undefined;
		if (e.key === "Enter" || e.key === " ") {
			if (!isOpen) openNotch(openingPanel());
		} else if (turn && isOpen) cyclePanel((turn * flow()) as 1 | -1);
		else return;
		e.preventDefault();
	};

	// ── Its menu ──
	const keyboardRequest = useRef(0);
	/** Only the main Island can take the keyboard; the others close with the pointer. */
	const borrowKeyboard = (focus: () => void) => {
		if (windowLabel !== "main") return () => {};
		const request = ++keyboardRequest.current;
		invoke("search_focus", { active: true, restore: false })
			.then(() => {
				if (keyboardRequest.current === request) focus();
			})
			.catch(console.error);
		return () => {
			// StrictMode mounts effects twice: the second one cancels this.
			setTimeout(() => {
				if (keyboardRequest.current !== request || bloomModeRef.current === "search") return;
				if (keyboardInRef.current) bloomRef.current?.focus();
				else invoke("search_focus", { active: false, restore: true }).catch(console.error);
			}, 0);
		};
	};
	/** The notice on screen, for the menu to offer never to show it again. */
	const noticeShown = (): NoticeId | null => {
		if (isOpen) return null;
		if (bloomMode === "device" && deviceAlert) return "devices";
		if (shownCapture) return "captures";
		if (shownGreeting) return "greeting";
		if (agentAlert) return "agents";
		if (showTransfer || transferNotice !== null) return "transfers";
		if (showCapsPulse) return "capsLock";
		if (showUpdatePulse) return "update";
		if (showLowBatteryPulse) return "lowBattery";
		if (showPowerPulse) return "charger";
		return eventPeek && bloomMode === "music" ? "music" : null;
	};
	const stopNotice = (id: NoticeId) => {
		saveSetting(NOTICES.find((notice) => notice.id === id)!.key, "false");
		if (id === "devices") {
			deviceAlertQueueRef.current = [];
			setDeviceAlert(null);
		} else if (id === "captures") setCapture(null);
		else if (id === "greeting") setGreeting(false);
		else if (id === "transfers") setTransferNotice(null);
		else if (id === "capsLock") setShowCapsPulse(false);
		else if (id === "update") setShowUpdatePulse(false);
		else if (id === "lowBattery") setShowLowBatteryPulse(false);
		else if (id === "charger") setShowPowerPulse(false);
		setEventPeek(false);
	};
	const openMenu = (e: React.MouseEvent) => {
		const field = (e.target as Element).closest("input, textarea, [contenteditable]");
		if (field || bloomMode === "search") return;
		const pill = bloomRef.current!.getBoundingClientRect();
		// Under the pill, or under the strip of an open one: below it there is no room.
		const top = isOpen ? pill.top + 40 * scale : pill.bottom + 8;
		// With the menu key there is no pointer.
		const x = e.clientX || pill.left + pill.width / 2;
		hideStatusTooltip();
		setNotchPinned(true);
		setMenu({ x, top, notice: noticeShown() });
	};
	const closeMenu = () => setMenu(null);
	useEffect(() => {
		if (!menu) return;
		// Moving on to the menu left the pill: that counts once it closes.
		return () => {
			if (!bloomRef.current?.matches(":hover")) releaseDeferredRef.current = true;
			setNotchPinned(false);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [menu]);
	const menuGroups = (notice: NoticeId | null): DockMenuItem[][] => [
		...(notice
			? [
					[
						{
							id: "stop-notice",
							title: t(`notices.${notice}`),
							label: t("notices.hide"),
							icon: BellOff,
							run: () => stopNotice(notice)
						}
					]
				]
			: []),
		[
			{
				id: "mode",
				label: t("notch.menu.mode"),
				icon: PanelTop,
				items: [
					(["fixed", "smart", "peek"] as const).map((mode) => ({
						id: `mode-${mode}`,
						label: mode === "peek" ? t("notch.commandCenter.hidden") : t(`common.behavior.${mode}`),
						icon: mode === effectiveNotchMode ? CircleDot : Circle,
						run: () => {
							if (putAway) hideFor(0);
							changeNotchMode(mode);
						}
					}))
				]
			},
			{
				id: "hide",
				label: t(putAway ? "notch.menu.show" : "notch.menu.hideHour"),
				icon: putAway ? Eye : EyeOff,
				run: () => hideFor(putAway ? 0 : HIDE_MS)
			},
			{
				id: "focus",
				label: t(focusMode ? "notch.menu.focusOff" : "notch.menu.focusOn"),
				icon: Moon,
				run: toggleFocusMode
			}
		],
		[
			{
				id: "settings",
				label: t("notch.menu.settings"),
				icon: Settings,
				run: () => invoke("open_settings_window").catch(console.error)
			}
		]
	];
	const hideFor = (ms: number) => {
		const until = ms ? Date.now() + ms : 0;
		setHiddenUntil(until);
		saveSetting(HIDDEN_UNTIL_KEY, String(until));
		if (ms) foldNotch();
	};

	// Bloom Search. Its shortcut also closes it; the keyboard then goes back to
	// the window that had it, unless the user has already moved to another one.
	const [searchHeight, setSearchHeight] = useState(SEARCH_MIN_HEIGHT);
	const openSearch = () => {
		// A panel being typed in lets go of the notch as it leaves, and that
		// must not close the one that replaces it.
		releaseDeferredRef.current = false;
		keyboardInRef.current = false;
		setKeyboardIn(false);
		setMenu(null);
		clearShelfCollapse();
		setDeviceAlert(null);
		setIsHovered(true);
		setIsOpen(true);
		setBloomMode("search");
	};
	const closeSearch = (restore: boolean) => {
		invoke("search_focus", { active: false, restore }).catch(console.error);
		setNotchPinned(false);
		setIsHovered(false);
		setIsOpen(false);
		setBloomMode(restingModeRef.current);
	};
	const toggleSearchRef = useRef(() => {});
	toggleSearchRef.current = () => {
		if (bloomModeRef.current === "search") closeSearch(true);
		else openSearch();
	};
	// The shortcut is taken from Windows once the Island can hear it, and again
	// when it changes anywhere: Settings, a profile, settings.json. That another
	// program has it is told in Settings.
	useEffect(() => {
		if (windowLabel !== "main") return;
		const unlisten = listen("search-open", () => toggleSearchRef.current());
		const unlistenWinKey = listen("open-search", () => toggleSearchRef.current());
		unlisten.then(() => invoke("apply_search_hotkey")).catch(() => {});
		return () => {
			unlisten.then((f) => f());
			unlistenWinKey.then((f) => f());
		};
	}, [windowLabel, searchEnabled, searchHotkey]);
	// Asking the search for a timer or a reminder turns that feature on.
	const startTimerFromSearch = (seconds: number) => {
		if (!settingsTimerEnabled) saveSetting("bloom-notch-timer-enabled", "true");
		if (!settingsCalendarEnabled) saveSetting("bloom-calendar-enabled", "true");
		setSettingsTimerEnabled(true);
		setSettingsCalendarEnabled(true);
		startTimer(seconds);
	};
	const addReminder = (text: string, at: number, every?: string) => {
		// Unlocks the sound here (user gesture) for when it is due.
		getTimerChimeCtx();
		if (!remindersEnabled) saveSetting("bloom-reminders-enabled", "true");
		if (!settingsCalendarEnabled) saveSetting("bloom-calendar-enabled", "true");
		setSettingsCalendarEnabled(true);
		reminders.add(text, at, every);
	};

	// The timer's duration field pins the notch while focused. Unmounting a
	// focused input fires no blur, so the ref callback also lets go.
	const timerInputCallbackRef = useCallback(
		(el: HTMLInputElement | null) => {
			timerInputRef.current = el;
			if (!el) setNotchPinned(false);
		},
		[setNotchPinned]
	);

	// In peek mode, briefly show the notch when a new track starts or playback
	// resumes. The notch itself never switches views for media; the collapsed
	// pill follows the live-activity rule below.
	useEffect(() => {
		const isNewTrackWhilePlaying = mediaInfo.title !== lastTrackRef.current && isPlaying;
		const justStartedPlaying = isPlaying && !lastPlayingRef.current;

		// Peek notch on media events (play start or track change)
		if (
			effectiveNotchMode === "peek" &&
			(isNewTrackWhilePlaying || justStartedPlaying) &&
			noticeAllowed("music", focusModeRef.current)
		) {
			triggerEventPeek(3000);
		}

		lastTrackRef.current = mediaInfo.title;
		lastPlayingRef.current = isPlaying;
	}, [isPlaying, mediaInfo.title, effectiveNotchMode, triggerEventPeek]);

	// Leave a panel that has just been turned off in Settings.
	useEffect(() => {
		const panel = asNotchPanel(bloomMode);
		if (panel && !panelAvailable(panel)) {
			setBloomMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [
		settingsCalendarEnabled,
		settingsControlsPanelEnabled,
		settingsDevicesPanelEnabled,
		settingsSystemPanelEnabled,
		settingsNotesPanelEnabled,
		settingsClipboardPanelEnabled,
		weatherPanelEnabled,
		mirrorEnabled,
		ambientEnabled,
		prompterEnabled,
		voiceEnabled,
		bloomMode,
		isOpen
	]);

	// Leave the music view when music is turned off or the player ends its media
	// session: an open notch falls back to the remembered panel.
	useEffect(() => {
		if (bloomMode === "music" && !(settingsMusicModeEnabled && mediaInfo.has_media)) {
			setBloomMode(isOpen ? openingPanel() : collapsedMode);
		}
	}, [settingsMusicModeEnabled, mediaInfo.has_media, bloomMode, isOpen]);

	// A device connecting or disconnecting takes the pill for a few seconds,
	// like the Dynamic Island: its drawing, name and battery. It never takes
	// over a notch the user has open, an announcement or the shelf. In peek
	// and smart modes it shows the notch for as long as it lasts.
	//
	// Alerts for other devices wait their turn (two drives plugged in
	// together show one after the other); a newer alert for the device on
	// screen replaces it. The queue is short: a burst of devices shouldn't
	// hold the notch for long.
	const deviceAlertQueueRef = useRef<Omit<DeviceAlert, "runId">[]>([]);
	const presentDeviceAlertRef = useRef<(alert: Omit<DeviceAlert, "runId">) => void>(() => {});
	presentDeviceAlertRef.current = (alert) => {
		if (!noticeAllowed("devices", focusModeRef.current)) return;
		const duration = alert.connected ? DEVICE_ALERT_MS.connected : DEVICE_ALERT_MS.disconnected;
		setDeviceAlert({ ...alert, runId: Date.now() });
		setDeviceAlertOnScreen(true);
		setBloomMode("device");
		if (effectiveNotchMode === "peek") triggerEventPeek(duration);
		if (deviceAlertTimerRef.current) clearTimeout(deviceAlertTimerRef.current);
		deviceAlertTimerRef.current = setTimeout(() => {
			const next = deviceAlertQueueRef.current.shift();
			if (next && !isOpenRef.current && noticeAllowed("devices", focusModeRef.current))
				presentDeviceAlertRef.current(next);
			else {
				deviceAlertQueueRef.current = [];
				setDeviceAlert(null);
			}
		}, duration);
	};
	const showDeviceAlert = useCallback((alert: Omit<DeviceAlert, "runId">) => {
		const mode = bloomModeRef.current;
		if (isOpenRef.current || mode === "announcement" || mode === "shelf") return;
		const current = deviceAlertRef.current;
		if (current && current.id !== alert.id) {
			const queue = deviceAlertQueueRef.current.filter((queued) => queued.id !== alert.id);
			deviceAlertQueueRef.current = [...queue, alert].slice(-DEVICE_ALERT_QUEUE);
			return;
		}
		presentDeviceAlertRef.current(alert);
	}, []);

	useEffect(() => {
		if (!isNotch) return;
		const unlistenConnection = listen<BluetoothConnection>(
			"bluetooth-connection",
			({ payload }) => {
				showDeviceAlert({
					id: payload.id,
					art: deviceLookFor(payload.name) ?? deviceArtFor(payload),
					name: payload.name,
					connected: payload.connected,
					battery: payload.battery
				});
				// A disconnected device's bud levels are out of date by its next connect.
				if (!payload.connected) {
					setBudsById((all) => {
						if (!(payload.id in all)) return all;
						const { [payload.id]: _gone, ...rest } = all;
						return rest;
					});
				}
			}
		);
		// Windows often reports a battery level a moment after the device
		// connects; fill it into the alert if that device is still showing.
		const unlistenBattery = listen<{ id: string; battery: number }>(
			"bluetooth-battery",
			({ payload }) => {
				setDeviceAlert((alert) =>
					alert && alert.id === payload.id && alert.connected
						? { ...alert, battery: payload.battery }
						: alert
				);
			}
		);
		// Earbuds that report each bud's and the case's level send them a
		// moment after connecting.
		const unlistenBuds = listen<BudsBattery & { id: string }>("bluetooth-buds", ({ payload }) => {
			const { id, ...buds } = payload;
			setDeviceAlert((alert) =>
				alert && alert.id === id && alert.connected ? { ...alert, buds } : alert
			);
			setBudsById((all) => ({ ...all, [id]: buds }));
		});
		// USB devices, and what's plugged into the 3.5 mm jack. A wired audio
		// device's drawing can be picked in Connected devices.
		const showWired = ({ payload }: { payload: UsbConnection }) => {
			const name = usbDisplayName(payload);
			showDeviceAlert({
				id: payload.id,
				art: (isWiredAudio(payload.class) ? deviceLookFor(name) : null) ?? usbArtFor(payload),
				name,
				connected: payload.connected,
				battery: null,
				usb: true
			});
		};
		const unlistenUsb = listen<UsbConnection>("usb-connection", showWired);
		const unlistenJack = listen<UsbConnection>("wired-audio-connection", showWired);
		return () => {
			unlistenConnection.then((f) => f());
			unlistenBattery.then((f) => f());
			unlistenUsb.then((f) => f());
			unlistenJack.then((f) => f());
			unlistenBuds.then((f) => f());
		};
	}, [isNotch, showDeviceAlert]);

	// In a dev build, any drawing can be shown from the console, e.g.
	// __bloomDeviceAlert("stem-buds", "AirPods Pro", true, 82), and a late
	// battery report sent with __bloomDeviceBattery("dev", 64).
	useEffect(() => {
		if (!import.meta.env.DEV) return;
		const w = window as unknown as Record<string, unknown>;
		w.__bloomDeviceAlert = (
			art: DeviceArtKey,
			name: string,
			connected = true,
			battery: number | null = null
		) => showDeviceAlert({ id: "dev", art, name, connected, battery });
		// __bloomUsb("disk", "SanDisk Cruzer Blade USB Device", true, "a")
		// stands in for the backend's usb-connection event.
		w.__bloomUsb = (kind: string, name: string, connected = true, id = "usb-dev") =>
			showDeviceAlert({
				id,
				art: usbArtFor({ class: kind, name }),
				name: usbDisplayName({ class: kind, name }),
				connected,
				battery: null,
				usb: true
			});
		// __bloomDeviceBuds("dev", [90, false], [80, true], [40, false]) stands
		// in for bluetooth-buds; pass null for a part with no reading.
		const part = (p: [number, boolean] | null) => (p ? { level: p[0], charging: p[1] } : null);
		w.__bloomDeviceBuds = (
			id: string,
			left: [number, boolean] | null,
			right: [number, boolean] | null,
			caseLevel: [number, boolean] | null
		) =>
			setDeviceAlert((alert) =>
				alert && alert.id === id && alert.connected
					? { ...alert, buds: { left: part(left), right: part(right), case: part(caseLevel) } }
					: alert
			);
		w.__bloomDeviceBattery = (id: string, battery: number) =>
			setDeviceAlert((alert) =>
				alert && alert.id === id && alert.connected ? { ...alert, battery } : alert
			);
	}, [showDeviceAlert]);

	// The clock row normally returns when the alert's exit animation ends.
	// If the alert never rendered (the notch was still starting up), there's
	// no exit to wait for, so bring it back shortly after the alert ends.
	useEffect(() => {
		if (deviceAlert) return;
		const timer = setTimeout(() => setDeviceAlertOnScreen(false), 400);
		return () => clearTimeout(timer);
	}, [deviceAlert]);

	// Back to the resting view once the alert is over.
	useEffect(() => {
		if (bloomMode === "device" && !deviceAlert) {
			setBloomMode(isOpenRef.current ? openingPanel() : collapsedMode);
		}
		// openingPanel only reads settings state already in this render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [bloomMode, deviceAlert, collapsedMode]);

	// The collapsed notch always shows its current live activity: music while a
	// session exists, the timer (with music in its bubble) once one is set, and
	// the clock otherwise. An open notch is left alone.
	useEffect(() => {
		if (isOpen || announcementOpenRef.current) return;
		if ((bloomMode === "status" || bloomMode === "music") && bloomMode !== collapsedMode) {
			setBloomMode(collapsedMode);
		}
	}, [collapsedMode, bloomMode, isOpen]);

	// Battery API
	useEffect(() => {
		let battery: any = null;
		let disposed = false;
		let removeListeners: (() => void) | undefined;

		const initBattery = async () => {
			try {
				battery = await (navigator as any).getBattery();
				if (disposed) return;

				const updateBattery = () => {
					setBatteryLevel(Math.round(battery.level * 100));
					setIsCharging(battery.charging);
				};

				updateBattery();

				battery.addEventListener("levelchange", updateBattery);
				battery.addEventListener("chargingchange", updateBattery);

				removeListeners = () => {
					battery.removeEventListener("levelchange", updateBattery);
					battery.removeEventListener("chargingchange", updateBattery);
				};
			} catch (e) {
				// Battery API not supported
			}
		};

		void initBattery();
		return () => {
			disposed = true;
			removeListeners?.();
		};
	}, []);

	// Listen for Volume Changes
	useEffect(() => {
		const unlisten = listen<{ volume: number; is_muted: boolean }>("volume-change", (event) => {
			noteLevel(volumeLevel.current, event.payload.volume * 100);
			setVolume(event.payload.volume);
			setIsMuted(event.payload.is_muted);
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// Wi-Fi is a three-state control: Off, on-but-not-connected, Connected.
	// The radio state alone can't tell those apart, so get_wifi_status returns
	// both flags, plus the connected network's name. Returns false so the startup loader knows to retry.
	const refreshWifiStatus = useCallback(async (): Promise<boolean> => {
		try {
			setWifiStatus(await invoke<WifiStatus>("get_wifi_status"));
			return true;
		} catch {
			return false;
		}
	}, []);

	// Seed the Wi-Fi pill at startup. The first call can fail while the WLAN
	// service is still coming up, so retry instead of leaving the pill stuck on
	// its default.
	useEffect(() => {
		let cancelled = false;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		const initializeWifiStatus = async (attempt: number) => {
			const loaded = await refreshWifiStatus();
			if (!loaded && !cancelled && attempt < 3) {
				retryTimer = setTimeout(() => void initializeWifiStatus(attempt + 1), (attempt + 1) * 1000);
			}
		};
		void initializeWifiStatus(0);
		return () => {
			cancelled = true;
			if (retryTimer) clearTimeout(retryTimer);
		};
	}, [refreshWifiStatus]);

	// Connected Bluetooth devices for the tile, refreshed whenever the backend
	// reports a device connecting, disconnecting, pairing or being removed.
	useEffect(() => {
		if (!bluetoothEnabled) {
			setBtConnectedNames([]);
			return;
		}
		const refresh = () =>
			invoke<{ name: string; connected: boolean }[]>("bluetooth_list_devices")
				.then((devices) =>
					setBtConnectedNames(devices.filter((d) => d.connected).map((d) => d.name))
				)
				.catch(() => {});
		let debounce: ReturnType<typeof setTimeout> | undefined;
		void refresh();
		const unlisten = listen("bluetooth-changed", () => {
			clearTimeout(debounce);
			debounce = setTimeout(() => void refresh(), 400);
		});
		return () => {
			clearTimeout(debounce);
			unlisten.then((f) => f());
		};
	}, [bluetoothEnabled]);

	// The backend reports connection changes and finished scans as they
	// happen, so the pill follows without waiting for the next poll.
	useEffect(() => {
		let debounce: ReturnType<typeof setTimeout> | undefined;
		const unlisten = listen("wifi-changed", () => {
			clearTimeout(debounce);
			debounce = setTimeout(() => void refreshWifiStatus(), 300);
		});
		return () => {
			clearTimeout(debounce);
			unlisten.then((f) => f());
		};
	}, [refreshWifiStatus]);

	// Load bluetooth/volume/brightness state on mount
	useEffect(() => {
		invoke<boolean>("get_bluetooth_state")
			.then(setBluetoothEnabled)
			.catch(() => {});
		invoke<boolean>("get_battery_saver_state")
			.then(setBatterySaverEnabled)
			.catch(() => {});
		invoke<{ volume: number; is_muted: boolean }>("get_volume_state")
			.then((state) => {
				noteLevel(volumeLevel.current, state.volume * 100);
				setVolume(state.volume);
				setIsMuted(state.is_muted);
			})
			.catch(() => {});
		invoke<number>("get_brightness")
			.then((brightness) => {
				noteLevel(brightnessLevel.current, brightness);
				setCurrentBrightness(brightness);
			})
			.catch(() => {});
	}, []);

	const refreshBatterySaver = useCallback(() => {
		invoke<boolean>("get_battery_saver_state")
			.then(setBatterySaverEnabled)
			.catch(() => {});
	}, []);

	const refreshBluetoothState = useCallback(() => {
		invoke<boolean>("get_bluetooth_state")
			.then(setBluetoothEnabled)
			.catch(() => {});
	}, []);

	// Refresh Wi-Fi, Bluetooth and battery saver while the command center is open so
	// changes made outside Bloom (keyboard toggle, Windows quick settings) show up.
	useEffect(() => {
		if (bloomMode !== "command-center") return;
		const refresh = () => {
			void refreshWifiStatus();
			refreshBluetoothState();
			refreshBatterySaver();
		};
		refresh();
		const interval = setInterval(refresh, 5000);
		return () => clearInterval(interval);
	}, [bloomMode, refreshWifiStatus, refreshBluetoothState, refreshBatterySaver]);

	// Poll system metrics for status widgets. Only the metrics a widget shows
	// are read; with none of them placed (the default), nothing is polled.
	const polled = METRICS.filter((id) =>
		[...statusWidgets.left, ...statusWidgets.right].includes(id)
	).join();
	const outOfSight = !isVisible || isHidden;
	useEffect(() => {
		if (!polled || outOfSight) return;
		return pollMetrics(METRICS.filter((id) => polled.split(",").includes(id)));
	}, [polled, outOfSight]);

	// Listen for brightness changes
	useEffect(() => {
		const unlisten = listen<{ brightness: number }>("brightness-change", (event) => {
			noteLevel(brightnessLevel.current, event.payload.brightness);
			setCurrentBrightness(event.payload.brightness);
		});
		return () => {
			unlisten.then((fn) => fn());
		};
	}, []);

	// Native Windows Media Controls - Listen for updates from background worker
	useEffect(() => {
		const unlisten = listen<MediaInfo>("media-update", (event) => {
			const info = event.payload;
			if (!info) return;
			latestMediaRef.current = info;
			if (!mediaAllowedRef.current) return;
			applyMediaInfo(info);
		});

		return () => {
			unlisten.then((fn) => fn());
		};
	}, [applyMediaInfo]);

	// Media controls via Tauri commands
	/* Unused saveAndBroadcast removed to fix TS build error */
	const togglePlayPause = useCallback(async () => {
		try {
			await invoke("media_play_pause");
			// Where the song is at this moment: the bar and the lyrics go on, or stop, there.
			const prev = mediaRef.current;
			const now = Date.now();
			const played = isPlaying && prev.position_updated_at ? now - prev.position_updated_at : 0;
			const position = (prev.position_ms ?? 0) + Math.max(0, played);
			mediaRef.current = {
				...prev,
				position_ms: Math.min(position, prev.duration_ms || position),
				position_updated_at: now
			};
			setMediaInfo(mediaRef.current);
			setIsPlaying(!isPlaying);
		} catch (e) {
			console.error("Failed to toggle play/pause:", e);
		}
	}, [isPlaying]);

	const skipNext = useCallback(async () => {
		try {
			await invoke("media_next");
		} catch (e) {
			console.error("Failed to skip next:", e);
		}
	}, []);

	const skipPrevious = useCallback(async () => {
		try {
			await invoke("media_previous");
		} catch (e) {
			console.error("Failed to skip previous:", e);
		}
	}, []);

	// Brings the app playing the displayed media to the front. The backend
	// targets the very session shown here; repeat clicks while it runs are ignored.
	const openMediaSource = useMemo(
		() =>
			singleFlight(async () => {
				try {
					await invoke("open_media_source_app");
				} catch (e) {
					console.error("Failed to open the media source app:", e);
				}
			}),
		[]
	);

	// Slide-push animation for prev/next buttons
	const prevFront = useAnimation();
	const prevBack = useAnimation();
	const nextFront = useAnimation();
	const nextBack = useAnimation();

	const animatePrev = useCallback(() => {
		skipPrevious();
		prevFront.set({ x: 0 });
		prevBack.set({ x: 30 });
		prevFront.start({ x: -30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
		prevBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
	}, [skipPrevious, prevFront, prevBack]);

	const animateNext = useCallback(() => {
		skipNext();
		nextFront.set({ x: 0 });
		nextBack.set({ x: -30 });
		nextFront.start({ x: 30, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
		nextBack.start({ x: 0, transition: { duration: 0.18, ease: [0.4, 0, 0.2, 1] } });
	}, [skipNext, nextFront, nextBack]);

	const sendVolume = useTrailingThrottle((newVol: number) => {
		invoke("set_volume", { volume: newVol }).catch(() => {});
	}, 50);

	const handleVolumeChange = useCallback(
		(newVol: number) => {
			noteLevel(volumeLevel.current, newVol * 100);
			setVolume(newVol);
			// set_volume unmutes for any non-zero level.
			setIsMuted(newVol === 0);
			sendVolume(newVol);
		},
		[sendVolume]
	);
	const toggleVolumeLevel = () => {
		// At 0 there is nothing to unmute: the level it had comes back.
		if (volume === 0) return handleVolumeChange(volumeLevel.current.before.percent / 100);
		setIsMuted(!isMuted);
		invoke("set_volume_muted", { muted: !isMuted }).catch(() => {});
	};

	// WiFi toggle
	const toggleWifi = useCallback(async () => {
		const previous = wifiStatus;
		const newState = !(previous?.enabled ?? false);
		setWifiStatus({
			enabled: newState,
			connected: newState ? (previous?.connected ?? false) : false,
			ssid: newState ? (previous?.ssid ?? null) : null
		});
		try {
			await invoke("set_wifi_state", { enabled: newState });
			// The radio and association take a moment to settle.
			setTimeout(() => void refreshWifiStatus(), 800);
		} catch (e) {
			setWifiStatus(previous);
			void refreshWifiStatus();
			console.error("Failed to toggle WiFi:", e);
		}
	}, [wifiStatus, refreshWifiStatus]);

	// Bluetooth toggle
	const toggleBluetooth = useCallback(async () => {
		const newState = !bluetoothEnabled;
		setBluetoothEnabled(newState);
		try {
			await invoke("set_bluetooth_state", { enabled: newState });
		} catch (e) {
			setBluetoothEnabled(!newState);
			refreshBluetoothState();
			console.error("Failed to toggle Bluetooth:", e);
		}
	}, [bluetoothEnabled, refreshBluetoothState]);

	// The notch never takes focus, and native `title` tooltips only show for an
	// active window, so the status widgets draw their own. A tooltip opens
	// after a tooltip-like delay, by which time the battery details fetched on
	// enter are in. Under the status strip it hangs below the pill; once the
	// notch is open the pill is the tall panel, so it sits beside the pill on
	// the widget's side instead, level with the widget.
	const showStatusTooltip = useCallback(
		(id: string, widget: HTMLElement) => {
			if (statusTooltipTimerRef.current) clearTimeout(statusTooltipTimerRef.current);
			statusTooltipTimerRef.current = setTimeout(() => {
				const pill = bloomRef.current?.getBoundingClientRect();
				const own = widget.getBoundingClientRect();
				// Client rects are zoomed by the notch scale; offsets are not.
				const strip = widget.closest(".island-bar")?.getBoundingClientRect();
				if (strip) {
					// At an end of the screen it grows inwards.
					const side = own.left < window.innerWidth / 2 ? "under-left" : "under-right";
					setStatusTooltip({ id, side, offset: (strip.bottom - own.bottom) / scale + 8 });
				} else if (!pill) {
					setStatusTooltip({ id, side: "below", offset: 8 });
				} else if (
					!isOpen ||
					// Beside it there is no room for the card.
					Math.min(pill.left, window.innerWidth - pill.right) < 200 * scale
				) {
					const gap = (pill.bottom - own.bottom) / scale;
					setStatusTooltip({ id, side: "below", offset: Math.max(0, gap) + 8 });
				} else if (own.left + own.width / 2 >= pill.left + pill.width / 2) {
					const gap = (pill.right - own.right) / scale;
					setStatusTooltip({ id, side: "right", offset: Math.max(0, gap) + 10 });
				} else {
					const gap = (own.left - pill.left) / scale;
					setStatusTooltip({ id, side: "left", offset: Math.max(0, gap) + 10 });
				}
			}, 400);
		},
		[scale, isOpen]
	);

	const hideStatusTooltip = useCallback(() => {
		if (statusTooltipTimerRef.current) clearTimeout(statusTooltipTimerRef.current);
		statusTooltipTimerRef.current = null;
		setStatusTooltip(null);
	}, []);

	// Widgets unmount when the notch collapses, without a mouse leave, and an
	// open card is placed for the notch's shape when it opened.
	useEffect(() => {
		hideStatusTooltip();
	}, [isHovered, isOpen, hideStatusTooltip]);

	const refreshBatteryDetails = useCallback(() => {
		invoke<BatteryDetails>("get_battery_details")
			.then(setBatteryDetails)
			.catch((err) => console.error("Failed to read battery details:", err));
		refreshBatterySaver();
	}, [refreshBatterySaver]);

	useEffect(() => {
		invoke<BatteryDetails>("get_battery_details")
			.then(setBatteryDetails)
			.catch(() => {});
	}, []);

	// Brightness change with throttling
	const sendBrightness = useTrailingThrottle((newVal: number) => {
		invoke("set_brightness", { brightness: newVal }).catch(() => {});
	}, 50);

	const handleBrightnessChange = useCallback(
		(newVal: number) => {
			noteLevel(brightnessLevel.current, newVal);
			setCurrentBrightness(newVal);
			sendBrightness(newVal);
		},
		[sendBrightness]
	);
	const toggleBrightnessLevel = () => {
		handleBrightnessChange(currentBrightness > 0 ? 0 : brightnessLevel.current.before.percent);
	};

	// Where this display has a mode of its own (Settings), that is the one changed.
	const changeDockMode = (mode: DisplayMode) => {
		if (monitorId && monitorModeOverride(dockMonitorModes, monitorId)) {
			const modes = setMonitorModeOverride(dockMonitorModes, monitorId, mode);
			setDockMonitorModes(modes);
			saveSetting(DOCK_MONITOR_MODES_KEY, serializeMonitorModes(modes));
			return;
		}
		setDockMode(mode);
		saveSetting("bloom-dock-mode", mode);
	};
	const changeNotchMode = (mode: DisplayMode) => {
		if (monitorId && monitorModeOverride(notchMonitorModes, monitorId)) {
			const modes = setMonitorModeOverride(notchMonitorModes, monitorId, mode);
			setNotchMonitorModes(modes);
			saveSetting(NOTCH_MONITOR_MODES_KEY, serializeMonitorModes(modes));
			return;
		}
		setNotchMode(mode);
		saveSetting("bloom-notch-mode", mode);
	};
	const toggleFocusMode = () => {
		setFocusMode(!focusMode);
		saveSetting("bloom-focus-mode", String(!focusMode));
	};

	const toggleCalendarMode = (e: React.MouseEvent) => {
		e.stopPropagation();
		// A finished Pomodoro keeps its cycle (the tap opens the Island to continue it).
		if (timerOn && isTimerFinished && !pomodoro) {
			resetTimer();
			return;
		}
		// The time is part of the notch: a click opens it like anywhere else.
		// Once open, it is a shortcut to the calendar.
		if (!isOpen) {
			openNotch(openingPanel());
		} else if (settingsCalendarEnabled) {
			setBloomMode("calendar");
		}
	};

	// Where a status tooltip card sits and how it slides in, by placement.
	const statusTooltipMotion = (side: StatusTooltipSide, offset: number) => {
		if (side === "under-left" || side === "under-right") {
			return {
				style: { top: `calc(100% + ${offset}px)`, [side === "under-left" ? "left" : "right"]: 0 },
				hidden: { opacity: 0, y: -4 },
				shown: { opacity: 1, y: 0 }
			};
		}
		if (side === "below") {
			return {
				style: { top: `calc(100% + ${offset}px)`, left: "50%" },
				hidden: { opacity: 0, x: "-50%", y: -4 },
				shown: { opacity: 1, x: "-50%", y: 0 }
			};
		}
		// Top-aligned with the widget rather than centered on it: the widgets
		// sit near the top of the screen, which would cut a centered card off.
		const nudge = side === "right" ? -4 : 4;
		return {
			style: { top: -8, [side === "right" ? "left" : "right"]: `calc(100% + ${offset}px)` },
			hidden: { opacity: 0, x: nudge, y: 0 },
			shown: { opacity: 1, x: 0, y: 0 }
		};
	};

	// A status widget with its tooltip card, which hangs outside the pill.
	const statusWidget = (
		id: string,
		tooltip: string,
		content: React.ReactNode,
		onEnter?: () => void,
		onActivate?: () => void
	) => (
		<div
			className={`passive-feature ${onActivate ? "is-clickable" : ""}`}
			key={id}
			role={onActivate && "button"}
			aria-label={onActivate && tooltip}
			tabIndex={onActivate && 0}
			onClick={(event) => {
				if (!onActivate) return;
				event.stopPropagation();
				onActivate();
			}}
			onKeyDown={(event) => {
				if (!onActivate || (event.key !== "Enter" && event.key !== " ")) return;
				event.preventDefault();
				onActivate();
			}}
			onMouseEnter={(e) => {
				onEnter?.();
				showStatusTooltip(id, e.currentTarget);
			}}
			onMouseLeave={hideStatusTooltip}
		>
			{content}
			<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
				{statusTooltip?.id === id &&
					(() => {
						const placed = statusTooltipMotion(statusTooltip.side, statusTooltip.offset);
						return (
							<m.div
								className="status-tooltip"
								style={placed.style}
								initial={placed.hidden}
								animate={placed.shown}
								exit={placed.hidden}
								transition={{ duration: 0.15 }}
							>
								{tooltip}
							</m.div>
						);
					})()}
			</AnimatePresence>
		</div>
	);

	// Small tools at the ends of the status strip: the search, what is using the
	// microphone or the camera, and a new version.
	const searchWidget =
		searchEnabled &&
		statusWidget(
			"search",
			t("notch.search.open"),
			<Search size={12} strokeWidth={2.4} />,
			undefined,
			() => {
				hideStatusTooltip();
				invoke("search_focus", { active: true, restore: false }).catch(console.error);
				openSearch();
			}
		);
	const privacyWidget =
		privacyKind &&
		statusWidget(
			"privacy",
			[
				privacyUse.camera.length > 0 &&
					t("notch.privacy.camera", { apps: privacyUse.camera.join(", ") }),
				privacyUse.mic.length > 0 && t("notch.privacy.mic", { apps: privacyUse.mic.join(", ") })
			]
				.filter(Boolean)
				.join("\n"),
			<PrivacyIcon kind={privacyKind} />,
			undefined,
			() => {
				hideStatusTooltip();
				invoke("open_app", {
					appName: `ms-settings:privacy-${privacyKind === "camera" ? "webcam" : "microphone"}`
				}).catch(console.error);
			}
		);
	const openNetworkSettings = () => {
		hideStatusTooltip();
		invoke("open_app", { appName: "ms-settings:network" }).catch(console.error);
	};
	const showOffline = offline && offlineBadge;
	const offlineWidget =
		showOffline &&
		statusWidget(
			"offline",
			t("notch.status.offline"),
			<WifiOff size={12} strokeWidth={2.4} />,
			undefined,
			openNetworkSettings
		);
	const focusWidget =
		focusMode &&
		statusWidget(
			"focus",
			t("notch.status.focusOff"),
			<Moon size={12} strokeWidth={2.4} />,
			undefined,
			() => {
				hideStatusTooltip();
				toggleFocusMode();
			}
		);
	const updateWidget =
		newRelease &&
		statusWidget(
			"update",
			t("notch.status.updateTo", { version: newRelease.version }),
			<GreenDownArrowIcon />,
			undefined,
			() => {
				hideStatusTooltip();
				openUrl(newRelease.url).catch(console.error);
			}
		);

	// Open the System panel from any of its status widgets. It is off by
	// default, so the widgets only become shortcuts when the panel is enabled.
	const openSystemPanel = settingsSystemPanelEnabled
		? () => {
				hideStatusTooltip();
				setIsHovered(true);
				openNotch("system");
			}
		: undefined;

	// Render a status widget by ID
	const renderStatusWidget = (id: string) => {
		switch (id) {
			case "weather":
				if (!settingsWeatherEnabled || temperature === null) return null;
				return statusWidget(
					"weather",
					cityName ? `${weatherCondition} — ${cityName}` : weatherCondition,
					<>
						<WeatherIcon size={12} strokeWidth={2.2} />
						<span className="label">
							{temperature}°{tempUnit === "fahrenheit" ? t("ui.app.f") : t("ui.app.c")}
						</span>
					</>,
					undefined,
					weatherPanelEnabled
						? () => {
								hideStatusTooltip();
								openNotch("weather");
							}
						: undefined
				);
			case "battery":
				if (!hasBattery) return null;
				return statusWidget(
					"battery",
					batteryTooltip(
						batteryDetails,
						{ level: batteryLevel, charging: isCharging },
						batterySaverEnabled
					),
					<>
						<BatteryIcon
							charging={isCharging}
							level={batteryLevel}
							threshold={lowBatteryThreshold}
						/>
						<span className="label">{batteryLevel}%</span>
					</>,
					refreshBatteryDetails
				);
			case "keyboard": {
				if (!keyboard) return null;
				const name = [keyboard.display_name, keyboard.ime_mode].filter(Boolean).join(" · ");
				const several = keyboard.count > 1;
				return statusWidget(
					"keyboard",
					[
						several ? t("notch.status.keyboardNext", { name }) : name,
						keyboard.caps_lock && t("notch.status.capsLock")
					]
						.filter(Boolean)
						.join("\n"),
					<>
						{keyboard.caps_lock && <ArrowBigUpDash size={12} strokeWidth={2.2} />}
						<span className="label">{keyboard.short_label}</span>
					</>,
					undefined,
					several ? nextKeyboard : undefined
				);
			}
			case "date": {
				const today = new Date();
				return statusWidget(
					"date",
					today.toLocaleDateString(getFormatLocale(), { dateStyle: "full" }),
					<span className="label">
						{today
							.toLocaleDateString(getFormatLocale(), {
								weekday: "short",
								day: "numeric",
								month: "short"
							})
							.replace(",", "")}
					</span>,
					undefined,
					settingsCalendarEnabled
						? () => {
								hideStatusTooltip();
								openNotch("calendar");
							}
						: undefined
				);
			}
			case "cpu":
				return statusWidget(
					"cpu",
					t("notch.status.cpuUsage"),
					<StatusMetricsWidget id="cpu" />,
					undefined,
					openSystemPanel
				);
			case "ram":
				return statusWidget(
					"ram",
					t("notch.status.ramUsage"),
					<StatusMetricsWidget id="ram" />,
					undefined,
					openSystemPanel
				);
			case "disk":
				return statusWidget(
					"disk",
					t("notch.status.freeDiskSpace"),
					<StatusMetricsWidget id="disk" />,
					undefined,
					openSystemPanel
				);
			case "net":
				return statusWidget(
					"net",
					t("notch.status.networkSpeed"),
					<StatusMetricsWidget id="net" />,
					undefined,
					openSystemPanel
				);
			default:
				return null;
		}
	};

	// Music mode shows any time we have media info (playing or paused) and music mode setting is enabled
	const isMusicMode = mediaInfo.has_media && bloomMode === "music" && settingsMusicModeEnabled;
	// A media session remains reachable on hover after its activity fades, or
	// whenever the compact music display is disabled.
	const showMusicOnStatusHover =
		!isOpen &&
		isHovered &&
		bloomMode === "status" &&
		settingsMusicModeEnabled &&
		mediaInfo.has_media &&
		(!musicActivityVisible || !settingsMusicCompactNotch);
	const showCompactMusicIcons = isMusicMode || showMusicOnStatusHover;
	// The bar has the widgets at its ends.
	const statusStripShown = !bar && (bloomMode === "status" ? isHovered || statusAlways : isOpen);

	// What the closed Island adds to the clock, when nothing else asks for the pill.
	const pillFree =
		!isOpen &&
		!agentAlert &&
		!agentAlertOnScreen &&
		!deviceAlertOnScreen &&
		!cardOnScreen &&
		!showNotice &&
		!showTransfer &&
		!showFocusPulse &&
		!showCapsPulse &&
		!showPowerPulse &&
		!showLowBatteryPulse &&
		!showUpdatePulse;
	const pillCall = pillFree && (bloomMode === "status" || bloomMode === "music") ? call : null;
	const pillMeeting =
		pillFree && bloomMode === "status" && (meetingSoon || (!isHovered && !pillCall))
			? meeting
			: null;
	canShowHud.current = pillFree && !outOfSight && (bloomMode === "status" || bloomMode === "music");
	const shownHud = canShowHud.current ? islandHud : null;
	const showHud = shownHud !== null;
	// The song, in a second line under the clock.
	const [titleShown, setTitleShown] = useState(false);
	const [verseShown, setVerseShown] = useState(false);
	useEffect(() => {
		if (closedMedia !== "title" || !isPlaying || !mediaInfo.title) return;
		setTitleShown(true);
		const timer = setTimeout(() => setTitleShown(false), CLOSED_TITLE_MS);
		return () => {
			clearTimeout(timer);
			setTitleShown(false);
		};
	}, [closedMedia, isPlaying, mediaInfo.title]);
	const songLine =
		pillFree &&
		!pillCall &&
		!showHud &&
		isMusicMode &&
		isPlaying &&
		!isHovered &&
		closedMedia !== "cover";
	const songLineShown = songLine && (closedMedia === "title" ? titleShown : verseShown);
	// Only a line of light, with nothing to tell and nobody near.
	const asLine =
		shape === "micro-line" &&
		isExpanded &&
		pillFree &&
		!isHidden &&
		interactionState === "none" &&
		!isAnyInteraction &&
		(bloomMode === "status" || bloomMode === "music") &&
		!timerActive &&
		!voiceOn &&
		!pillMeeting?.soon &&
		!pillCall &&
		!showHud &&
		!songLineShown;

	const timerTotal = pomodoro ? PHASE_SECONDS[pomodoro.phase] : lastDurationSeconds;
	// One thing at a time around the rim, and nothing with the Island open: what is
	// inside tells it better.
	const rimShare: RimShare =
		outOfSight || asLine
			? null
			: isDragHovering
				? { of: "fixed", share: 1 }
				: isOpen
					? null
					: timerActive && !isTimerFinished
						? { of: "timer", total: timerTotal }
						: showTransfer && transfers[0]?.percent != null
							? { of: "fixed", share: transfers[0].percent / 100 }
							: isMusicMode && mediaInfo.duration_ms
								? { of: "media", media: mediaInfo }
								: null;

	// On an OLED screen: it never stays in the same place, and dims when nothing happens.
	const oledShift = useFlag("bloom-oled-shift");
	useEffect(() => {
		if (!isNotch || !oledShift || !bloomRef.current) return;
		return oledPixelShift(bloomRef.current, { edge: floats ? undefined : "top" });
	}, [isNotch, oledShift, floats]);
	const oledDim = useFlag("bloom-oled-dim-idle");
	const [idle, setIdle] = useState(false);
	const resting =
		oledDim &&
		pillFree &&
		bloomMode === "status" &&
		!isAnyInteraction &&
		!timerActive &&
		!pillMeeting &&
		!pillCall &&
		!showHud;
	useEffect(() => {
		if (!resting) return;
		const timer = setTimeout(() => setIdle(true), IDLE_MS);
		return () => {
			clearTimeout(timer);
			setIdle(false);
		};
	}, [resting]);

	// The 24-hour clock is ~16px narrower than the 12-hour one. The faces of the clock have
	// their own width, and the timer is always written the same way.
	const clock24hTrim =
		(timeFormat24h && clockFace !== "analog" && clockFace !== "words" ? 16 : 0) -
		(timerActive || voiceOn ? 0 : CLOCK_FACE_WIDTH[clockFace] - CLOCK_FACE_WIDTH.classic);

	// Calculate width dynamically based on enabled features
	const getDynamicWidth = () => {
		const panel = (width: number) => Math.max(width, statusFitWidth);
		if (bloomMode === "search") return SEARCH_WIDTH;
		if (bloomMode === "look") return LOOK_SIZE.width;
		if (bloomMode === "annotate") return ANNOTATE_SIZE.width;
		if (cardOnScreen) return cardSize.current.width;
		if (agentAlert || (agentAlertOnScreen && !isOpen && !deviceAlertOnScreen)) {
			const width = agentActivityFitWidth + 24;
			return agentSessionsExpanded && agentSessionCount > 0
				? Math.max(width, AGENT_SESSIONS_MIN_WIDTH)
				: width;
		}
		if (liveShown) {
			return liveExpanded
				? Math.max(liveFitWidth + 24, 340)
				: Math.max(220, Math.min(380, liveFitWidth + 24));
		}
		if (showNotice) return 340;
		if (showTransfer) return 280;
		if (bloomMode === "announcement" && announcement && !announcementDismissed) return 380;
		if (bloomMode === "device" && deviceAlert) return 330;
		if (isCalendarMode)
			return panel(
				Math.max(PANEL_WIDTH, calendarPanelWidth(settingsTimerEnabled || remindersEnabled))
			);
		if (bloomMode === "shelf") return 380;
		if (bloomMode === "wifi" || bloomMode === "bluetooth" || bloomMode === "qr")
			return panel(PANEL_WIDTH);
		if (asNotchPanel(bloomMode) && (isOpen || bloomMode !== "command-center"))
			return panel(PANEL_WIDTH);
		if (showHud) return 250;
		if (pillMeeting) return Math.max(340, statusFitWidth);
		if (pillCall) return isHovered ? 400 : 250;
		if (showMusicOnStatusHover) {
			return 170 + (settingsVisualizerEnabled ? 30 : 0);
		}
		if (bloomMode === "status" && isHovered && !bar) {
			const totalWidgets = statusWidgets.left.length + statusWidgets.right.length;
			return Math.max(Math.min(200 + totalWidgets * 50, 380) - clock24hTrim, statusFitWidth);
		}
		if (isMusicMode && isOpen) return PANEL_WIDTH;
		if (showFocusPulse && !isHovered) return 300;
		if (showCapsPulse && !isHovered) return 230;
		if ((showPowerPulse || showLowBatteryPulse || showUpdatePulse) && !isHovered) return 200;
		if (statusStripShown) return Math.max(140 - clock24hTrim, statusFitWidth);

		if (songLineShown) return 260;
		let w = 140 - clock24hTrim;
		if (isMusicMode) {
			if (settingsVisualizerEnabled && isPlaying) w += 30;
			if (settingsAlbumArtEnabled) w += 30;
		}

		return w;
	};

	// What the classic player shares with the compact one (see CompactMediaPlayer).
	const sleepSet = useSyncExternalStore(sleepTimer.subscribe, sleepTimer.get) !== null;
	const [choosingSleep, setChoosingSleep] = useState(false);
	// Where a jump went, until Windows tells it: the next one starts from there.
	const [jump, setJump] = useState<Pick<MediaInfo, "position_ms" | "position_updated_at">>({});
	useEffect(() => setJump({}), [mediaInfo.position_ms, mediaInfo.position_updated_at]);
	const playerMedia = { ...mediaInfo, ...jump, is_playing: isPlaying };
	const canSkip = isLong(playerMedia) && mediaInfo.seek_enabled;
	const skipBy = (by: number) => {
		const positionMs = skipTarget(playerMedia, by);
		setJump({ position_ms: positionMs, position_updated_at: Date.now() });
		invoke("media_seek", { positionMs }).catch(() => setJump({}));
	};

	const severalPlayers = (mediaInfo.players?.length ?? 0) > 1;
	const getDynamicHeight = () => {
		if (!isExpanded || !isVisible || isHidden) {
			return isImpacted ? 28.9 : 44.2;
		}
		if (bloomMode === "search") return searchHeight;
		if (bloomMode === "look") return LOOK_SIZE.height;
		if (bloomMode === "annotate") return ANNOTATE_SIZE.height;
		if (cardOnScreen) return cardSize.current.height;
		if (agentAlert || (agentAlertOnScreen && !isOpen && !deviceAlertOnScreen)) {
			return agentSessionsExpanded && agentSessionCount > 0 ? agentSessionsHeight : 36;
		}
		if (liveShown) {
			return liveExpanded ? Math.min(204, 44 + liveActivities.items.length * 56) : 36;
		}
		// Announcement card: body is line-clamped, so a fixed size fits both cases.
		if (bloomMode === "announcement" && announcement && !announcementDismissed) {
			return announcement.url ? 168 : 148;
		}
		// Device alert: the drawing, with room for its motion.
		if (bloomMode === "device" && deviceAlert) return 76;
		// Sized to the calendar's week-row count. A February of four weeks keeps
		// the height of five: the timer column needs it.
		if (bloomMode === "calendar")
			return 112 + Math.max(5, calendarRows(calendarMonth, calendarMondayFirst)) * 30;
		// Shelf expands on mode alone (no hover needed: there is no cursor
		// hover during an OS drag) and is sized to exactly one row of tiles,
		// plus room for the scrollbar once the tiles overflow it.
		if (bloomMode === "shelf") {
			if (shelfItems.length === 0) return 130;
			return (shelfOverflowing ? 190 : 176) + (shelfBarShown ? 32 : 0);
		}
		if (bloomMode === "command-center") return isOpen ? COMMAND_CENTER_HEIGHT : 36;
		if (bloomMode === "system") return SYSTEM_PANEL_HEIGHT;
		if (bloomMode === "weather") return WEATHER_HEIGHT;
		if (bloomMode === "devices") {
			return devicesPanelHeight;
		}
		if (bloomMode === "notes") return NOTES_HEIGHT;
		if (bloomMode === "clipboard") return CLIPBOARD_HEIGHT;
		if (bloomMode === "voice") return VOICE_HEIGHT;
		if (bloomMode === "wifi" || bloomMode === "bluetooth") return 300;
		if (bloomMode === "ambient" && timerOn) return AMBIENT_HEIGHT;
		if (
			bloomMode === "mirror" ||
			bloomMode === "ambient" ||
			bloomMode === "prompter" ||
			bloomMode === "qr"
		)
			return TOOL_PANEL_HEIGHT;
		if (bloomMode === "status") return 36;
		if (isMusicMode && isOpen) {
			const hasProgressBar = (mediaInfo.duration_ms ?? 0) > 0;
			if (choosingOutput) return 170;
			let h = mediaLayout === "compact" ? 116 : 120;
			if (hasProgressBar) h += mediaLayout === "compact" ? 16 : 22;
			if (severalPlayers) h += 8;
			if (mediaLayout === "compact") {
				if (compactVolumeExpanded) h += 36;
			}
			return lyricsShown ? h + (mediaLayout === "compact" ? 4 : 14) : h;
		}
		return songLineShown ? 54 : 36;
	};

	// The line being sung, in both layouts of the player.
	const lyricLine = (onActiveChange: (active: boolean) => void) => (
		<LyricLine
			title={mediaInfo.title}
			artist={mediaInfo.artist}
			durationMs={mediaInfo.duration_ms ?? null}
			getPositionMs={() =>
				(mediaInfo.position_ms ?? 0) +
				(isPlaying && mediaInfo.position_updated_at
					? Date.now() - mediaInfo.position_updated_at
					: 0)
			}
			isPlaying={isPlaying}
			onActiveChange={onActiveChange}
		/>
	);
	const lyrics = lyricLine(setLyricsShown);

	const isCalendarMode = bloomMode === "calendar";
	// The timer and the reminders share the column beside the calendar.
	const [sideTool, setSideTool] = useState<"reminders" | "timer" | "garden">("reminders");
	const [pickedDay, setPickedDay] = useState<number | null>(null);
	const [draftDay, setDraftDay] = useState<number | null>(null);
	const sideTools = (["reminders", "timer", "garden"] as const).filter((tool) =>
		tool === "reminders"
			? remindersEnabled
			: settingsTimerEnabled && (tool === "timer" || gardenEnabled)
	);
	const sideView = sideTools.includes(sideTool) ? sideTool : (sideTools[0] ?? "timer");
	// Bloom can stay up across a month change: entering the calendar starts
	// from the current month. Layout effect so the old month never paints.
	useLayoutEffect(() => {
		if (!isCalendarMode) return;
		setSideTool(timerActive ? "timer" : "reminders");
		setPickedDay(null);
		const now = new Date();
		setCalendarMonth((prev) =>
			prev.getFullYear() === now.getFullYear() && prev.getMonth() === now.getMonth()
				? prev
				: new Date(now.getFullYear(), now.getMonth(), 1)
		);
		// Only on the way in: a timer started there must not move the view.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isCalendarMode]);
	// Island glow: the album art, or a flat color (fixed, Windows accent or
	// wallpaper). It follows the music unless "always" is on.
	const glowCss = glowColor(glowMode, { accent: glowAccent, wallpaper: glowWallpaper });
	const showGlow =
		glowMode !== "off" &&
		settingsAmbienceEnabled &&
		isOpen &&
		(glowMode === "album"
			? isMusicMode && !!albumArtUrl && !isCalendarMode
			: glowCss !== null && (glowAlways || (isMusicMode && !isCalendarMode)));
	// Arrows switch between the two tool panels; wheel/swipe can also open one
	// directly from the collapsed pill or a live activity.
	const panelsHere = isOpen && asNotchPanel(bloomMode) ? NOTCH_PANELS.filter(panelAvailable) : [];
	const showPanelArrows = panelsHere.length > 1;
	const showPanelTabs = panelsHere.length >= PANEL_TABS_FROM;
	/** What of the Island can also stay on the desktop, from its own panel. */
	const pinnable = isOpen && WIDGET_KINDS.find((kind) => kind === bloomMode);

	// Both sides of the status strip get equal width around the centered
	// clock, so the notch must fit the clock plus twice the wider side. Widget
	// widths vary (network speed especially), so they are measured rather than
	// counted, whenever one of the three changes size. The width only grows
	// during a hover, so a live label getting shorter doesn't make the notch
	// jitter. Layout widths are unaffected by the notch scale. An open panel
	// keeps the strip, with arrows by the clock.
	measureStatusFit.current = () => {
		if (!statusStripShown) return setStatusFitWidth(0);
		// offsetWidth, not scrollWidth: an open tooltip card overflows its
		// widget and must not widen the notch.
		const side = Math.max(
			leftWidgetsRef.current?.offsetWidth ?? 0,
			rightWidgetsRef.current?.offsetWidth ?? 0
		);
		const clock = timeCenterRef.current?.offsetWidth ?? 0;
		// The pill's 12px padding on each side, and a 10px gap to the clock; or
		// the arrows (4px away, 18px wide), and 6px to them.
		const gap = (showPanelArrows ? 28 : 10) + (pinnable ? 22 : 0);
		const needed = Math.ceil(clock + 2 * (side + gap) + 24);
		if (side > 0) setStatusFitWidth((width) => Math.max(width, needed));
	};
	useLayoutEffect(() => {
		// The strip that is always there has less in it once the pointer leaves.
		if (bloomMode === "status") setStatusFitWidth(0);
		measureStatusFit.current();
	}, [statusStripShown, showPanelArrows, pinnable, isHovered]);

	// Close compact media player expansions when notch is unhovered or mode changes
	useEffect(() => {
		if (mediaLayout === "compact") {
			setCompactVolumeExpanded(false);
		}
	}, [isHovered, mediaLayout, bloomMode]);
	useEffect(() => {
		if (!isOpen || bloomMode !== "music") setChoosingOutput(false);
	}, [isOpen, bloomMode]);

	// The pill's target geometry: the animation springs toward it, and the
	// window region below is cut from it, so the region is already at the
	// final size while the pill animates.
	const pillTargetY = !isReady ? 250 : isVisible ? (isHidden ? -100 : restingY) : -150;
	const pillTargetWidth = !isReady
		? 34
		: isExpanded && isVisible && !isHidden
			? asLine
				? MICRO_LINE.width
				: getDynamicWidth()
			: isImpacted
				? 39.1
				: 30.6;
	const pillHeight = getDynamicHeight();
	const pillTargetHeight = !isReady
		? 34
		: asLine
			? MICRO_LINE.height
			: bar && isImpacted && pillHeight <= 36
				? TOP_BAR
				: pillHeight + (showPanelTabs && isVisible && !isHidden ? PANEL_TABS_HEIGHT : 0);
	// Beside the pill: the music, or the time while something else has the pill, or the weather.
	const satellite =
		!split || !isExpanded || outOfSight || isOpen || pillHeight > 54
			? null
			: musicActivity
				? "music"
				: timerActive || voiceOn
					? "clock"
					: settingsWeatherEnabled && temperature !== null
						? "weather"
						: "date";
	const pillShift = wing
		? ((windowWidth / scale - pillTargetWidth) / 2) * (wing === "left" ? -1 : 1)
		: islandShift(
				windowWidth / scale,
				pillTargetWidth,
				{ position: islandPosition, offset: islandOffset },
				{
					left: showShelfBubble || agentBubbleVisible ? BUBBLES_LEFT : BESIDE,
					right: satellite
						? SPLIT_GAP + SATELLITE_WIDTH + BESIDE
						: showMusicBubble
							? BUBBLE_RIGHT
							: bar && isOpen
								? WINDOW_BUTTONS
								: BESIDE
				}
			);
	const barShown = bar && isImpacted && !outOfSight;
	barRef.current = barShown ? { x: 0, y: 0, width: windowWidth, height: TOP_BAR * scale } : null;
	satelliteRef.current = satellite && {
		x: windowWidth / 2 + (pillShift + pillTargetWidth / 2 + SPLIT_GAP) * scale,
		y: restingY * scale,
		width: SATELLITE_WIDTH * scale,
		height: CLOSED_RADIUS * 2 * scale
	};
	// Shadow and the edge flares beside the pill.
	pillTargetRef.current = notchPillBox(
		windowWidth,
		scale,
		pillTargetY,
		pillTargetWidth,
		pillTargetHeight,
		24,
		pillShift
	);
	pillRowsRef.current = () =>
		roundedRows(
			notchPillBox(
				windowWidth,
				scale,
				pillTargetY,
				pillTargetWidth,
				pillTargetHeight,
				0,
				pillShift
			),
			(isOpen ? OPEN_RADIUS : CLOSED_RADIUS) * scale,
			floats ? "round" : { flare: flares ? FLARE * scale : 0 },
			wing ?? undefined
		);

	// In a corner of the screen, only the side away from it has a curve.
	const flares =
		isImpacted && !floats && !asLine && (!wing || (wing === "left" ? "end" : "start"));
	const bottomRadius = isOpen ? OPEN_RADIUS : CLOSED_RADIUS;

	/** At the height of the pill, from its middle to that side of the window. */
	const bubblePlace = (from: "left" | "right"): CSSProperties => ({
		[from]: `calc(50% ${from === "left" ? "+" : "-"} ${pillShift}px)`,
		marginTop: restingY
	});
	// In a corner, the three of them are where there is room.
	const besidePill = getDynamicWidth() / 2 + 8;
	const countSide = wing === "left" ? "left" : "right";
	const countAway = countSide === "left" ? -28 : 28;
	const shelfGap = besidePill + (wing === "left" && showMusicBubble ? MUSIC_SLOT : 0);
	const agentGap = shelfGap + (showShelfBubble ? COUNT_SLOT : 0);
	const musicSide = wing === "right" ? "right" : "left";
	const musicAway = musicSide === "left" ? -28 : 28;
	const musicGap =
		besidePill +
		(wing === "right" ? COUNT_SLOT * (Number(showShelfBubble) + Number(agentBubbleVisible)) : 0);
	/** Its margin from the middle of the pill, in the side it goes out to. */
	const marginOf = (side: "left" | "right", gap: number) =>
		side === "left" ? { marginLeft: gap } : { marginRight: gap };
	const topRadius = floats && isOpen ? OPEN_RADIUS : isImpacted && !floats ? 0 : CLOSED_RADIUS;

	// Clip the notch window to what it draws (see window_region.rs): outside
	// these rectangles the window takes no clicks, whatever its click-through
	// state. Measured before paint, only when something it is made of changes:
	// the clock, the volume or a timer moving on never do. What fades out is
	// let go when it is gone (see reportNotchRect).
	const pillTarget = pillTargetRef.current;
	const bubblesOffset = getDynamicWidth();
	useLayoutEffect(() => {
		if (!isNotch) return;
		updateNotchRegion();
		reportNotchRect.current(true);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		isNotch,
		pillTarget.x,
		pillTarget.y,
		pillTarget.width,
		pillTarget.height,
		bubblesOffset,
		showMusicBubble,
		showShelfBubble,
		agentBubbleVisible,
		barShown,
		satellite !== null,
		flares,
		shelfItems.length,
		visibleUnread.length,
		isHovered,
		statusTooltip,
		isVisible && settingsCornersEnabled
	]);
	useEffect(() => sendNotchRegion.dispose, [sendNotchRegion]);

	// The colours of the devices' drawings, from the first one on.
	const drawsDevices = useRef(false);
	drawsDevices.current ||= bloomMode === "device" || bloomMode === "devices";

	// Every panel comes and goes the same way, and a failure inside one leaves the
	// rest of the notch working.
	const panel = (mode: BloomMode, content: React.ReactNode) => (
		<AnimatePresence>
			{bloomMode === mode && (
				<m.div
					key={mode}
					className="panel-frame"
					initial={{ opacity: 0, y: 6 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, transition: { duration: 0.11 } }}
					transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
				>
					<ErrorBoundary
						name={mode}
						fallback={<p className="panel-failed">{t("ui.errorBoundary.panel")}</p>}
					>
						<Suspense fallback={null}>{content}</Suspense>
					</ErrorBoundary>
				</m.div>
			)}
		</AnimatePresence>
	);

	const widgets = parseWidgets(useChoice("bloom-desktop-widgets", textOrNull));
	const pinned = pinnable && widgets.some((each) => each.kind === pinnable);
	const togglePin = (kind: WidgetKind) => {
		const room = { width: window.screen.availWidth, height: window.screen.availHeight };
		const next = widgets.some((each) => each.kind === kind)
			? unpinWidget(widgets, kind)
			: pinWidget(widgets, kind, room);
		saveWidgets(next).catch((error) => {
			console.error("Changing the widgets of the desktop failed:", error);
			saveSetting("bloom-desktop-widgets", JSON.stringify(widgets));
		});
	};

	const leftWidgets = (
		<>
			{focusWidget}
			{statusWidgets.left.map(renderStatusWidget)}
		</>
	);
	// What the bar opened closes by itself if the pointer never gets to it.
	const barLeave = useRef<ReturnType<typeof setTimeout>>(undefined);
	const statusBar = bar && isImpacted && (
		<m.div
			className={`island-bar ${isOpen ? "is-open" : ""} ${islandPosition === "center" ? "" : `beside-${islandPosition}`}`}
			dir="ltr"
			style={
				{
					// What the pill takes of it.
					"--pill-end": `${windowWidth / scale / 2 - Math.abs(pillShift) + pillTargetWidth / 2}px`
				} as CSSProperties
			}
			initial={{ y: -TOP_BAR }}
			animate={{ y: outOfSight ? -TOP_BAR - 2 : 0 }}
			transition={springs.radius}
			onMouseEnter={() => {
				clearTimeout(barLeave.current);
				setIsNotchHovered(true);
			}}
			onMouseLeave={() => {
				setIsNotchHovered(false);
				if (!isOpen) return;
				barLeave.current = setTimeout(() => {
					if (!document.querySelector(".island-bar:hover, .bloom:hover")) releaseNotchHover();
				}, BAR_LEAVE_MS);
			}}
			onWheel={handleWheel}
			onContextMenu={openMenu}
		>
			<div className="passive-features-group">
				{searchWidget}
				{leftWidgets}
			</div>
			<div className="passive-features-group">
				{statusWidgets.right.map(renderStatusWidget)}
				{offlineWidget}
				{updateWidget}
				{privacyWidget}
			</div>
		</m.div>
	);

	const screen = (
		<div
			className="screen"
			// Nothing inside keeps moving while the notch is out of sight.
			data-paused={!isVisible || isHidden || undefined}
			style={{ overflow: "hidden" }}
		>
			{/* Screen Corners (Top) */}
			<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
				{isVisible && settingsCornersEnabled && (
					<>
						<m.div
							className="screen-corner top-left"
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
						/>
						<m.div
							className="screen-corner top-right"
							initial={{ opacity: 0 }}
							animate={{ opacity: 1 }}
							exit={{ opacity: 0 }}
						/>
					</>
				)}
			</AnimatePresence>

			<div
				style={{
					zoom: scale,
					width: "100%",
					display: "flex",
					justifyContent: wing ?? "center",
					position: "relative"
				}}
			>
				{statusBar}
				{drawsDevices.current && (
					<Suspense>
						<DeviceArtDefs />
					</Suspense>
				)}
				<m.div
					ref={bloomRef}
					className={`bloom ${isHovered && !agentAlert ? "expanded" : ""} ${isImpacted ? "is-impacted" : ""} ${isDragHovering ? "drag-hover" : ""} ${showPanelTabs ? "has-tabs" : ""} ${floats ? "floats" : ""} ${idle ? "is-idle" : ""} ${wing ? `wing-${wing}` : ""} ${bar && isImpacted ? "in-bar" : ""} ${asLine ? "is-line" : ""}`}
					// Open, it holds what it shows; a button can hold nothing.
					role={isOpen ? "group" : "button"}
					aria-expanded={isOpen ? undefined : false}
					aria-labelledby="island-name"
					tabIndex={-1}
					onKeyDown={onIslandKey}
					onContextMenu={openMenu}
					onMouseDown={(e) => {
						if (e.button === 1 && wheelsVolume) e.preventDefault();
					}}
					onAuxClick={(e) => {
						if (e.button === 1 && wheelsVolume) toggleVolumeLevel();
					}}
					onMouseEnter={() => setIsNotchHovered(true)}
					onMouseLeave={() => setIsNotchHovered(false)}
					onWheel={handleWheel}
					onPointerDown={(e) => {
						const target = e.target as HTMLElement;
						if (!movesByItself(target) && !target.closest("input, textarea, [role='slider']"))
							touchSwipe.down(e);
					}}
					onPointerMove={onTouchMove}
					onPointerUp={touchSwipe.end}
					onPointerCancel={touchSwipe.end}
					initial={{
						x: wing ? 0 : pillShift,
						y: 250,
						width: 30.6,
						height: 44.2,
						borderTopLeftRadius: 18,
						borderTopRightRadius: 18,
						borderBottomLeftRadius: 18,
						borderBottomRightRadius: 18,
						scaleX: 1,
						scaleY: 1,
						opacity: 0
					}}
					animate={{
						x: wing ? 0 : pillShift,
						y: pillTargetY,
						width: pillTargetWidth,
						height: pillTargetHeight,
						opacity: isVisible ? 1 : 0,
						scaleX: 1,
						scaleY: 1,
						borderTopLeftRadius: topRadius,
						borderTopRightRadius: topRadius,
						borderBottomLeftRadius: wing === "left" ? 0 : bottomRadius,
						borderBottomRightRadius: wing === "right" ? 0 : bottomRadius,
						pointerEvents: isVisible ? "auto" : "none"
					}}
					onClick={(e) => {
						e.stopPropagation();
						if (!isOpen) openNotch(openingPanel());
					}}
					onHoverStart={() => {
						releaseDeferredRef.current = false;
						if (!agentAlert) setIsHovered(true);
						// Hovering the shelf cancels its post-drop auto-close.
						if (bloomMode === "shelf") clearShelfCollapse();
					}}
					onHoverEnd={releaseNotchHover}
					onAnimationComplete={() => reportNotchRect.current()}
					style={
						{
							originY: 0,
							"--radius-shell": `${bottomRadius}px`
						} as CSSProperties
					}
					transition={{
						default: springs.box,
						// Like the corners, never past the end: it would come off the edge of the screen.
						y: springs.radius,
						opacity: springs.fade,
						borderTopLeftRadius: springs.radius,
						borderTopRightRadius: springs.radius,
						borderBottomLeftRadius: springs.radius,
						borderBottomRightRadius: springs.radius
					}}
				>
					<IslandName id="island-name" hour24={timeFormat24h} />
					<IslandSurface
						share={rimShare}
						followPointer
						flares={flares}
						closedBottom={floats}
						reflective={edgeShineEnabled && !asLine}
						resolutionScale={scale}
					/>
					{asLine && <span className="line-reach" />}
					<AnimatePresence>
						{showGlow && (
							<m.div
								ref={glowRef}
								className="notch-ambient-glow"
								data-reactive={glowReactive || undefined}
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.15 }}
							>
								<div className="notch-glow-light">
									{glowMode === "album" ? (
										<AnimatePresence mode="wait">
											{albumArtUrl && (
												<m.div
													key={albumArtUrl}
													className="notch-glow-art"
													initial={{ opacity: 0, scale: 1.1 }}
													animate={{ opacity: 1, scale: 1.8 }}
													exit={{ opacity: 0 }}
													transition={{ duration: 0.3 }}
												>
													<AmbientArt src={albumArtUrl} />
												</m.div>
											)}
										</AnimatePresence>
									) : (
										<div
											className="notch-glow-color"
											style={{ "--notch-glow-color": glowCss } as CSSProperties}
										/>
									)}
								</div>
							</m.div>
						)}
					</AnimatePresence>
					<AnimatePresence mode="wait">
						{isExpanded && (
							<m.div
								key="bloom-content"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.1 }}
								style={{
									width: "100%",
									height: "100%",
									display: "flex",
									flexDirection: "column",
									alignItems: "center",
									position: "relative",
									borderRadius: "inherit"
								}}
							>
								{/* Faster Waiting Transition Area */}
								<AnimatePresence mode="wait">
									{isOpen && isMusicMode && !isCalendarMode ? (
										<m.div
											key="expanded-music"
											className={`expanded-music-container${severalPlayers && !choosingOutput ? " has-players" : ""}`}
											initial={{ opacity: 0, scale: 0.98 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
											transition={{ type: "spring", stiffness: 500, damping: 30 }}
										>
											{choosingOutput ? (
												<div className="cc cc-in-player" onClick={(e) => e.stopPropagation()}>
													<Suspense>
														<AudioOutputs onClose={() => setChoosingOutput(false)} />
													</Suspense>
												</div>
											) : mediaLayout === "compact" ? (
												<CompactMediaPlayer
													mediaInfo={mediaInfo}
													albumArtUrl={albumArtUrl}
													albumArtKey={albumArtKey}
													sourceAppIcon={sourceAppIcon}
													isPlaying={isPlaying}
													visualizerEnabled={settingsVisualizerEnabled}
													volume={displayVolume}
													volumeExpanded={compactVolumeExpanded}
													onVolumeExpandedChange={setCompactVolumeExpanded}
													onTogglePlayPause={togglePlayPause}
													onVolumeChange={handleVolumeChange}
													prevFront={prevFront}
													prevBack={prevBack}
													nextFront={nextFront}
													nextBack={nextBack}
													onAnimatePrev={animatePrev}
													onAnimateNext={animateNext}
													lyrics={lyrics}
													onOpenSource={openMediaSource}
													onChooseOutput={() => setChoosingOutput(true)}
												/>
											) : (
												<div className="compact-premium-layout">
													<div className="album-art-section">
														<m.button
															type="button"
															className="premium-album-art media-source-btn"
															whileHover={{ scale: 1.05 }}
															whileTap={{ scale: 0.95 }}
															aria-label={t("notch.music.openSourceApp")}
															title={t("notch.music.openSourceApp")}
															onClick={(e) => {
																e.stopPropagation();
																openMediaSource();
															}}
														>
															<AnimatePresence mode="wait" initial={false}>
																{albumArtUrl ? (
																	<m.img
																		key={`art-${albumArtKey}`}
																		src={albumArtUrl}
																		alt={t("notch.music.artAlt")}
																		initial={{ rotateY: 90, opacity: 0 }}
																		animate={{ rotateY: 0, opacity: 1 }}
																		exit={{ rotateY: -90, opacity: 0 }}
																		transition={{ duration: 0.3, ease: "easeInOut" }}
																		style={{ width: "100%", height: "100%", objectFit: "cover" }}
																	/>
																) : (
																	<m.div
																		key="placeholder"
																		className="art-placeholder-mini"
																		initial={{ rotateY: 90, opacity: 0 }}
																		animate={{ rotateY: 0, opacity: 1 }}
																		exit={{ rotateY: -90, opacity: 0 }}
																		transition={{ duration: 0.3, ease: "easeInOut" }}
																	>
																		{sourceAppIcon ? (
																			<img
																				src={sourceAppIcon}
																				alt=""
																				className="media-source-logo"
																				draggable={false}
																			/>
																		) : (
																			<MusicNoteIcon size={32} className="music-placeholder-svg" />
																		)}
																	</m.div>
																)}
															</AnimatePresence>
														</m.button>
													</div>

													<div className="metadata-controls-section-middle">
														<div className="track-header-row">
															<button
																type="button"
																className="track-info-middle media-source-btn"
																title={t("notch.music.openSourceApp")}
																onClick={(e) => {
																	e.stopPropagation();
																	openMediaSource();
																}}
															>
																<TitleMarquee title={mediaInfo.title} />
																<span className="cmp-byline">
																	<span className="premium-artist">{mediaInfo.artist}</span>
																	{isLong(playerMedia) && <TimeLeft media={playerMedia} />}
																</span>
																{lyrics}
																<span className="sr-only">{t("notch.music.openSourceApp")}</span>
															</button>
															<m.button
																type="button"
																className="cmp-btn cmp-btn-side cmp-sleep-button classic-sleep"
																onClick={(e) => {
																	e.stopPropagation();
																	setChoosingSleep(!choosingSleep);
																}}
																whileTap={{ scale: 0.9 }}
																aria-label={t("surfaces4c.media.sleep.title")}
																aria-pressed={sleepSet}
																aria-expanded={choosingSleep}
																title={t("surfaces4c.media.sleep.title")}
															>
																<Moon size={15} aria-hidden="true" />
															</m.button>
															<div className="header-visualizer-wrap">
																{settingsVisualizerEnabled && (
																	<div className="header-visualizer">
																		<Visualizer
																			isPlaying={isPlaying && !outOfSight}
																			bars={5}
																			height={18}
																		/>
																	</div>
																)}
																<m.button
																	className="classic-audio-output-btn"
																	onClick={(e) => {
																		e.stopPropagation();
																		setChoosingOutput(true);
																	}}
																	whileTap={{ scale: 0.9 }}
																	title={t("notch.music.audioOutput")}
																>
																	<HeadphonesIcon size={20} style={{ opacity: 0.5 }} />
																</m.button>
															</div>
														</div>

														{choosingSleep ? (
															<SleepRow
																media={playerMedia}
																onChosen={() => setChoosingSleep(false)}
															/>
														) : (
															<div className={`controls-row-sleek${canSkip ? " has-skips" : ""}`}>
																{canSkip && <SkipButton by={SKIP_BACK_MS} onSkip={skipBy} />}
																<m.button
																	className="sleek-btn previous-btn"
																	onClick={(e) => {
																		e.stopPropagation();
																		animatePrev();
																	}}
																	whileHover={{ scale: 1.2 }}
																	whileTap={{ scale: 0.9 }}
																	transition={{ type: "spring", stiffness: 400, damping: 25 }}
																>
																	<div
																		style={{
																			position: "relative",
																			width: 32,
																			height: 16,
																			overflow: "hidden"
																		}}
																	>
																		<m.div
																			animate={prevBack}
																			style={{
																				position: "absolute",
																				inset: 0,
																				display: "flex",
																				alignItems: "center",
																				justifyContent: "center"
																			}}
																		>
																			<SkipBackIcon size={32} />
																		</m.div>
																		<m.div
																			animate={prevFront}
																			style={{
																				position: "absolute",
																				inset: 0,
																				display: "flex",
																				alignItems: "center",
																				justifyContent: "center"
																			}}
																		>
																			<SkipBackIcon size={32} />
																		</m.div>
																	</div>
																</m.button>

																<m.button
																	className="sleek-btn play-pause-btn-floating"
																	onClick={(e) => {
																		e.stopPropagation();
																		togglePlayPause();
																	}}
																	whileHover={{ scale: 1.2 }}
																	whileTap={{ scale: 0.95 }}
																	transition={{ type: "spring", stiffness: 400, damping: 25 }}
																>
																	<AnimatePresence mode="wait" initial={false}>
																		<m.div
																			key={isPlaying ? "pause" : "play"}
																			initial={{ opacity: 0, scale: 0.8 }}
																			animate={{ opacity: 1, scale: 1 }}
																			exit={{ opacity: 0, scale: 0.8 }}
																			transition={{ duration: 0.15 }}
																			style={{
																				display: "flex",
																				alignItems: "center",
																				justifyContent: "center"
																			}}
																		>
																			{isPlaying ? <PauseIcon size={26} /> : <PlayIcon size={26} />}
																		</m.div>
																	</AnimatePresence>
																</m.button>

																<m.button
																	className="sleek-btn next-btn"
																	onClick={(e) => {
																		e.stopPropagation();
																		animateNext();
																	}}
																	whileHover={{ scale: 1.2 }}
																	whileTap={{ scale: 0.9 }}
																	transition={{ type: "spring", stiffness: 400, damping: 25 }}
																>
																	<div
																		style={{
																			position: "relative",
																			width: 32,
																			height: 16,
																			overflow: "hidden"
																		}}
																	>
																		<m.div
																			animate={nextBack}
																			style={{
																				position: "absolute",
																				inset: 0,
																				display: "flex",
																				alignItems: "center",
																				justifyContent: "center"
																			}}
																		>
																			<SkipForwardIcon size={32} />
																		</m.div>
																		<m.div
																			animate={nextFront}
																			style={{
																				position: "absolute",
																				inset: 0,
																				display: "flex",
																				alignItems: "center",
																				justifyContent: "center"
																			}}
																		>
																			<SkipForwardIcon size={32} />
																		</m.div>
																	</div>
																</m.button>
																{canSkip && <SkipButton by={SKIP_FORWARD_MS} onSkip={skipBy} />}
															</div>
														)}

														<MediaSeekBar mediaInfo={playerMedia} isPlaying={isPlaying} />

														<div className="volume-slider-container">
															<VolumeLowIcon size={12} style={{ opacity: 0.5 }} />
															<div className="slider-track-premium">
																<input
																	type="range"
																	min="0"
																	max="1"
																	step="0.01"
																	aria-label={t("notch.music.volume")}
																	value={displayVolume}
																	onChange={(e) => handleVolumeChange(parseFloat(e.target.value))}
																	onPointerDown={(e) => e.stopPropagation()}
																	onClick={(e) => e.stopPropagation()}
																	className="premium-slider"
																/>
																<div
																	className="slider-progress-fill"
																	style={{ transform: `scaleX(${displayVolume})` }}
																/>
															</div>
															<VolumeHighIcon size={14} style={{ opacity: 0.5 }} />
														</div>
													</div>
												</div>
											)}
											{!choosingOutput && severalPlayers && (
												<div className="media-players">
													{mediaInfo.players?.map((player, i) => (
														<button
															key={player}
															type="button"
															aria-pressed={player === mediaInfo.player}
															aria-label={t("notch.music.player", { number: i + 1 })}
															title={t("notch.music.player", { number: i + 1 })}
															onClick={(e) => {
																e.stopPropagation();
																invoke("media_select", { player }).catch(console.error);
															}}
														/>
													))}
												</div>
											)}
										</m.div>
									) : (
										<m.div
											key="standard-view-group"
											initial={{ opacity: 0, y: -5 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, y: 5, transition: { duration: 0.1 } }}
											transition={{ duration: 0.2 }}
											style={{ width: "100%" }}
										>
											<div
												className="main-row"
												// Whoever puts a widget at the left wants it there.
												dir="ltr"
												// Compact activities yield the entire normal row as soon as a panel opens.
												style={
													(!isOpen && (agentAlert || agentAlertOnScreen || liveShown)) ||
													bloomMode === "device" ||
													deviceAlertOnScreen ||
													cardOnScreen ||
													bloomMode === "search" ||
													bloomMode === "look" ||
													bloomMode === "annotate" ||
													showNotice ||
													showTransfer ||
													showHud
														? { visibility: "hidden" }
														: undefined
												}
											>
												<AnimatePresence mode="wait">
													{!agentAlert &&
													!agentAlertOnScreen &&
													(showFocusPulse ||
														showCapsPulse ||
														showPowerPulse ||
														showLowBatteryPulse ||
														showUpdatePulse) &&
													!isHovered ? (
														showFocusPulse ? (
															<m.div
																key="focus-pulse-view"
																role="status"
																initial={{ opacity: 0, scale: 0.95 }}
																animate={{ opacity: 1, scale: 1 }}
																exit={{ opacity: 0, scale: 1.05 }}
																className="power-pulse-content"
															>
																<Moon size={13} strokeWidth={2.4} />
																<span className="label">
																	{t("notch.search.actions.focusMode.detail")}
																</span>
															</m.div>
														) : showCapsPulse ? (
															<m.div
																key="caps-pulse-view"
																role="status"
																initial={{ opacity: 0, scale: 0.95 }}
																animate={{ opacity: 1, scale: 1 }}
																exit={{ opacity: 0, scale: 1.05 }}
																className="power-pulse-content"
															>
																<ArrowBigUpDash size={14} strokeWidth={2.4} />
																<span className="label">{t("notch.status.capsLock")}</span>
															</m.div>
														) : showUpdatePulse ? (
															<m.div
																key="update-pulse-view"
																initial={{ opacity: 0, scale: 0.95 }}
																animate={{ opacity: 1, scale: 1 }}
																exit={{ opacity: 0, scale: 1.05 }}
																className="power-pulse-content"
															>
																<GreenDownArrowIcon />
																<span className="label" style={{ color: "#32D74B" }}>
																	{t("notch.status.updateAvailable")}
																</span>
															</m.div>
														) : (
															<m.div
																key="pulse-view"
																initial={{ opacity: 0, scale: 0.95 }}
																animate={{ opacity: 1, scale: 1 }}
																exit={{ opacity: 0, scale: 1.05 }}
																className="power-pulse-content"
															>
																{newRelease && <GreenDownArrowIcon />}
																<BatteryIcon
																	charging={isCharging}
																	level={batteryLevel}
																	threshold={lowBatteryThreshold}
																/>
																<span
																	className="label"
																	style={{ color: showLowBatteryPulse ? "#FF453A" : "inherit" }}
																>
																	{showLowBatteryPulse
																		? t("notch.status.lowBattery")
																		: isCharging
																			? t("notch.status.charging")
																			: t("notch.status.onBattery")}{" "}
																	• {batteryLevel}%
																</span>
															</m.div>
														)
													) : (
														<m.div
															key="standard-view"
															className="main-row-inner"
															initial={{ opacity: 0 }}
															animate={{ opacity: 1 }}
															exit={{ opacity: 0 }}
														>
															{/* Left: music on hover while a paused session remains, otherwise status widgets */}
															<div className="side-content left">
																{pillMeeting ? (
																	<span className="meeting-title" title={pillMeeting.event.title}>
																		{pillMeeting.event.title}
																	</span>
																) : pillCall ? (
																	<span
																		className="call-time"
																		title={
																			pillCall.app_name
																				? t("island5c.call.withApp", { app: pillCall.app_name })
																				: t("island5c.call.plain")
																		}
																	>
																		<Phone size={12} strokeWidth={2.4} aria-hidden="true" />
																		<span className="sr-only">
																			{pillCall.app_name
																				? t("island5c.call.withApp", { app: pillCall.app_name })
																				: t("island5c.call.plain")}
																		</span>
																		<ElapsedTime since={pillCall.started_at_ms} />
																	</span>
																) : showCompactMusicIcons && settingsVisualizerEnabled ? (
																	<AnimatePresence>
																		{settingsVisualizerEnabled && (
																			<m.div
																				key="visualizer"
																				initial={{ scale: 0.8, opacity: 0 }}
																				animate={{ scale: 1, opacity: 1 }}
																				exit={{ scale: 0.8, opacity: 0 }}
																			>
																				<Visualizer isPlaying={isPlaying && !outOfSight} />
																			</m.div>
																		)}
																	</AnimatePresence>
																) : !showCompactMusicIcons &&
																  !bar &&
																  (isHovered || statusStripShown) &&
																  (searchWidget || focusMode || statusWidgets.left.length > 0) ? (
																	<m.div
																		key="left-widgets"
																		ref={watchLeft}
																		className="passive-features-group"
																		initial={{ opacity: 0 }}
																		animate={{ opacity: 1 }}
																		exit={{ opacity: 0 }}
																		transition={{ duration: 0.2 }}
																	>
																		{isHovered && searchWidget}
																		{leftWidgets}
																	</m.div>
																) : null}
															</div>

															{/* Center - Time (always visible) */}
															<div className="time-center" ref={watchClock}>
																<AnimatePresence>
																	{showPanelArrows && (
																		<m.button
																			key="panel-prev"
																			type="button"
																			className="panel-arrow prev"
																			aria-label={t(
																				flow() === 1 ? "ui.app.previousPanel" : "ui.app.nextPanel"
																			)}
																			initial={{ opacity: 0, x: 4 }}
																			animate={{ opacity: 1, x: 0 }}
																			exit={{ opacity: 0, x: 4 }}
																			transition={{ duration: 0.15 }}
																			onClick={(e) => {
																				e.stopPropagation();
																				cyclePanel(-flow() as 1 | -1);
																			}}
																		>
																			<ChevronLeft size={12} strokeWidth={2.5} />
																		</m.button>
																	)}
																</AnimatePresence>
																{gardenEnabled &&
																	working &&
																	timerActive &&
																	!statusStripShown &&
																	!pillMeeting && (
																		<span className="timer-flower">
																			<Suspense>
																				{growing((progress) => (
																					<GrowingFlower
																						progress={progress}
																						seed={flowerSeed()}
																						size={14}
																					/>
																				))}
																			</Suspense>
																		</span>
																	)}
																<div className="time-flip-container" onClick={toggleCalendarMode}>
																	<AnimatePresence initial={false}>
																		{voiceOn ? (
																			<m.span
																				key="voice"
																				className="time compact-timer voice-on"
																				initial={{ rotateX: -90, opacity: 0 }}
																				animate={{ rotateX: 0, opacity: 1 }}
																				exit={{ rotateX: 90, opacity: 0 }}
																				transition={{
																					type: "spring",
																					stiffness: 600,
																					damping: 30
																				}}
																			>
																				<VoiceTime />
																			</m.span>
																		) : timerActive ? (
																			<m.span
																				key="timer"
																				className={`time compact-timer ${isTimerFinished ? "timer-finished" : ""}`}
																				initial={{ rotateX: -90, opacity: 0 }}
																				animate={{ rotateX: 0, opacity: 1 }}
																				exit={{ rotateX: 90, opacity: 0 }}
																				transition={{
																					type: "spring",
																					stiffness: 600,
																					damping: 30
																				}}
																			>
																				{isTimerFinished && (
																					<BellRing
																						size={13}
																						strokeWidth={2.5}
																						className="timer-bell"
																					/>
																				)}
																				<TimerDisplay />
																			</m.span>
																		) : (
																			<m.span
																				key="clock"
																				className="time"
																				initial={{ rotateX: -90, opacity: 0 }}
																				animate={{ rotateX: 0, opacity: 1 }}
																				exit={{ rotateX: 90, opacity: 0 }}
																				transition={{
																					type: "spring",
																					stiffness: 600,
																					damping: 30
																				}}
																			>
																				<NotchClock face={clockFace} hour24={timeFormat24h} />
																			</m.span>
																		)}
																	</AnimatePresence>
																</div>
																<AnimatePresence>
																	{showPanelArrows && (
																		<m.button
																			key="panel-next"
																			type="button"
																			className="panel-arrow next"
																			aria-label={t(
																				flow() === 1 ? "ui.app.nextPanel" : "ui.app.previousPanel"
																			)}
																			initial={{ opacity: 0, x: -4 }}
																			animate={{ opacity: 1, x: 0 }}
																			exit={{ opacity: 0, x: -4 }}
																			transition={{ duration: 0.15 }}
																			onClick={(e) => {
																				e.stopPropagation();
																				cyclePanel(flow());
																			}}
																		>
																			<ChevronRight size={12} strokeWidth={2.5} />
																		</m.button>
																	)}
																</AnimatePresence>
																{pinnable && (
																	<button
																		type="button"
																		className={`panel-arrow next pin-widget${showPanelArrows ? " after-arrow" : ""}`}
																		aria-pressed={pinned}
																		aria-label={t("morph6c.pin.add")}
																		title={t(pinned ? "morph6c.pin.remove" : "morph6c.pin.add")}
																		onClick={(e) => {
																			e.stopPropagation();
																			togglePin(pinnable);
																		}}
																	>
																		{pinned ? <PinOff size={11} /> : <Pin size={11} />}
																	</button>
																)}
																{newRelease && !isHovered && !bar && <div className="update-dot" />}
																{privacyKind && !isHovered && !bar && (
																	<PrivacyIcon kind={privacyKind} />
																)}
																{showOffline && !bar && (!statusStripShown || showCompactMusicIcons) && (
																	<WifiOff
																		className="offline-dot"
																		size={11}
																		strokeWidth={2.6}
																		role="img"
																		aria-label={t("notch.commandCenter.noInternet")}
																	/>
																)}
																{focusMode &&
																	!isOpen &&
																	!bar &&
																	(!statusStripShown || showCompactMusicIcons) && (
																		<button
																			type="button"
																			className="focus-moon"
																			aria-label={t("notch.status.focusOff")}
																			onClick={(e) => {
																				e.stopPropagation();
																				toggleFocusMode();
																			}}
																		>
																			<Moon size={11} strokeWidth={2.4} />
																		</button>
																	)}
															</div>

															{/* Right: album art on a retained music session, otherwise status widgets */}
															<div className="side-content right">
																{pillMeeting ? (
																	pillMeeting.soon && pillMeeting.link ? (
																		<button
																			type="button"
																			className="meeting-join"
																			title={new URL(pillMeeting.link).hostname}
																			onClick={(e) => {
																				e.stopPropagation();
																				openUrl(pillMeeting.link!).catch(console.error);
																			}}
																		>
																			{t("wire3c.island.join")}
																		</button>
																	) : (
																		<span
																			className={`meeting-in${pillMeeting.soon ? " is-soon" : ""}`}
																		>
																			{pillMeeting.minutes
																				? new Intl.NumberFormat(getFormatLocale(), {
																						style: "unit",
																						unit: "minute"
																					}).format(pillMeeting.minutes)
																				: t("wire3c.island.now")}
																		</span>
																	)
																) : pillCall ? (
																	<button
																		type="button"
																		className="call-mic"
																		aria-pressed={pillCall.muted}
																		aria-label={t("island5c.call.mute")}
																		title={t(
																			pillCall.muted ? "island5c.call.unmute" : "island5c.call.mute"
																		)}
																		onClick={(e) => {
																			e.stopPropagation();
																			void muteCall(!pillCall.muted);
																		}}
																	>
																		{isHovered && (
																			<span>
																				{t(
																					pillCall.muted
																						? "island5c.call.pcMicOff"
																						: "island5c.call.pcMic"
																				)}
																			</span>
																		)}
																		{pillCall.muted ? (
																			<MicOff size={13} strokeWidth={2.4} />
																		) : (
																			<Mic size={13} strokeWidth={2.4} />
																		)}
																	</button>
																) : showCompactMusicIcons &&
																  (settingsAlbumArtEnabled || showMusicOnStatusHover) ? (
																	<AnimatePresence mode="wait">
																		<m.div
																			key="album-art"
																			className="album-art-glow-wrapper"
																			initial={{ opacity: 0, scale: 0.8 }}
																			animate={{ opacity: 1, scale: 1 }}
																			exit={{ opacity: 0, y: -20, scale: 0.8 }}
																			transition={{ duration: 0.12 }}
																		>
																			{settingsAlbumArtEnabled &&
																				albumArtUrl &&
																				settingsCompactGlowEnabled && (
																					<img
																						src={albumArtUrl}
																						alt=""
																						className="album-art-glow-bg"
																						draggable={false}
																					/>
																				)}
																			<button
																				className={`album-art album-art-activity${!isPlaying ? " paused" : ""}`}
																				aria-label={t("ui.app.openMusic")}
																				onClick={(e) => {
																					e.stopPropagation();
																					openNotch("music");
																				}}
																				onContextMenu={(e) => {
																					e.preventDefault();
																					e.stopPropagation();
																					skipPrevious();
																				}}
																			>
																				<div className="album-art-inner">
																					<AnimatePresence mode="wait" initial={false}>
																						{settingsAlbumArtEnabled && albumArtUrl ? (
																							<m.img
																								key={`compact-art-${albumArtKey}`}
																								src={albumArtUrl}
																								alt={t("notch.music.artAlt")}
																								draggable={false}
																								initial={{ rotateY: 90, opacity: 0 }}
																								animate={{ rotateY: 0, opacity: 1 }}
																								exit={{ rotateY: -90, opacity: 0 }}
																								transition={{ duration: 0.25, ease: "easeInOut" }}
																								style={{
																									width: "100%",
																									height: "100%",
																									objectFit: "cover"
																								}}
																							/>
																						) : (
																							<m.div
																								key="compact-placeholder"
																								className="album-art-placeholder"
																								initial={{ rotateY: 90, opacity: 0 }}
																								animate={{ rotateY: 0, opacity: 1 }}
																								exit={{ rotateY: -90, opacity: 0 }}
																								transition={{ duration: 0.25, ease: "easeInOut" }}
																							>
																								{sourceAppIcon ? (
																									<img
																										src={sourceAppIcon}
																										alt=""
																										className="media-source-logo"
																										draggable={false}
																									/>
																								) : (
																									<MusicNoteIcon className="music-placeholder-svg-small" />
																								)}
																							</m.div>
																						)}
																					</AnimatePresence>
																				</div>
																			</button>
																		</m.div>
																	</AnimatePresence>
																) : !showCompactMusicIcons &&
																  !bar &&
																  (isHovered || statusStripShown) &&
																  (privacyWidget ||
																		updateWidget ||
																		offlineWidget ||
																		statusWidgets.right.length > 0) ? (
																	<m.div
																		key="right-widgets"
																		ref={watchRight}
																		className="passive-features-group"
																		initial={{ opacity: 0 }}
																		animate={{ opacity: 1 }}
																		exit={{ opacity: 0 }}
																		transition={{ duration: 0.2 }}
																	>
																		{statusWidgets.right.map(renderStatusWidget)}
																		{offlineWidget}
																		{isHovered && updateWidget}
																		{isHovered && privacyWidget}
																	</m.div>
																) : null}
															</div>
														</m.div>
													)}
												</AnimatePresence>
											</div>
											{songLine && (
												<div className="closed-song" data-shown={songLineShown || undefined}>
													{closedMedia === "lyrics"
														? lyricLine(setVerseShown)
														: `${mediaInfo.title}${mediaInfo.artist ? ` · ${mediaInfo.artist}` : ""}`}
												</div>
											)}
										</m.div>
									)}
								</AnimatePresence>

								{panel(
									"command-center",
									<ControlCenter
										wifi={wifiStatus}
										network={network}
										bluetooth={{ enabled: bluetoothEnabled, connectedNames: btConnectedNames }}
										dockMode={dockModeHere}
										notchMode={effectiveNotchMode}
										focusMode={focusMode}
										batterySaver={batterySaverEnabled}
										volume={displayVolume}
										muted={isMuted && volume > 0}
										brightness={currentBrightness}
										onVolume={handleVolumeChange}
										onToggleMute={toggleVolumeLevel}
										onBrightness={handleBrightnessChange}
										onToggleBrightness={toggleBrightnessLevel}
										onToggleWifi={toggleWifi}
										onOpenWifi={() => setBloomMode("wifi")}
										onToggleBluetooth={toggleBluetooth}
										onOpenBluetooth={() => setBloomMode("bluetooth")}
										onDockMode={changeDockMode}
										onNotchMode={changeNotchMode}
										onToggleFocus={toggleFocusMode}
										onClose={foldNotch}
										onPinChange={setNotchPinned}
									/>
								)}
								{/* Opened from the controls panel's Wi-Fi and Bluetooth cards. */}
								{panel(
									"wifi",
									<WifiPanel
										enabled={wifiEnabled}
										onToggle={toggleWifi}
										onBack={() => setBloomMode("command-center")}
										onShowQr={(wifi) => showQr({ wifi, back: "wifi" })}
										onPinChange={setNotchPinned}
									/>
								)}
								{panel(
									"bluetooth",
									<BluetoothPanel
										enabled={bluetoothEnabled}
										onToggle={toggleBluetooth}
										onBack={() => setBloomMode("command-center")}
										onPinChange={setNotchPinned}
									/>
								)}
								{panel(
									"devices",
									<ConnectedDevicesPanel
										data={connectedDevices}
										height={devicesPanelHeight}
										buds={budsById}
										lowThreshold={lowBatteryThreshold}
										onContentHeight={setDevicesContentHeight}
									/>
								)}
								{panel("notes", <NotesPanel onPinChange={setNotchPinned} />)}
								{panel(
									"clipboard",
									<ClipboardPanel
										items={clipboardItems}
										onChange={setClipboardItems}
										onPaste={pasteClipboardEntry}
										onCopyImage={(path) => invoke("copy_clipboard_image", { path })}
										onShowQr={(text) => showQr({ text, back: "clipboard" })}
										onPinChange={setNotchPinned}
									/>
								)}
								{/* Opened from the clipboard, a Wi-Fi network or the search. */}
								{panel(
									"qr",
									<QrModal
										text={qr.text}
										wifi={qr.wifi}
										onClose={() => (qr.back ? setBloomMode(qr.back) : foldNotch())}
										onPinChange={setNotchPinned}
									/>
								)}
								{panel(
									"mirror",
									<MirrorNotch
										active={isOpen && isVisible && !isHidden}
										onPinChange={setNotchPinned}
									/>
								)}
								{panel("ambient", <AmbientSound timerEnabled={timerOn} />)}
								{panel(
									"prompter",
									<Teleprompter
										active={isOpen && isVisible && !isHidden}
										captureHidden={captureHidden}
										onHideFromCapture={() => {
											saveSetting("bloom-hide-from-capture", "true");
											invoke("set_hide_from_capture", { enabled: true }).catch((error) => {
												console.error(error);
												saveSetting("bloom-hide-from-capture", "false");
											});
										}}
										onPinChange={setNotchPinned}
									/>
								)}
								{panel(
									"voice",
									<VoiceRecorder
										active={isOpen && isVisible && !isHidden}
										onSaved={keepFile}
										onPinChange={setNotchPinned}
										onElapsed={(seconds) => {
											voiceClock.set(seconds ?? 0);
											setVoiceOn(seconds !== null);
										}}
									/>
								)}
								{/* Opened from the shelf and from a screenshot. */}
								{panel(
									"look",
									<QuickLookModal path={viewedPath} onClose={() => setBloomMode("shelf")} />
								)}
								{panel(
									"annotate",
									<AnnotateCaptureModal
										path={viewedPath}
										onClose={foldNotch}
										onSaved={(path) => {
											keepFile(path);
											setBloomMode("shelf");
										}}
									/>
								)}
								{panel("system", <SystemPanel />)}
								{panel(
									"weather",
									<WeatherPanel
										onOpenSettings={() => {
											invoke("open_settings_window").catch(console.error);
										}}
									/>
								)}
								{panel(
									"search",
									<Launcher
										onClose={closeSearch}
										onHeightChange={setSearchHeight}
										onStartTimer={startTimerFromSearch}
										onShowQr={(text) => {
											closeSearch(false);
											showQr({ text });
										}}
										onAddReminder={addReminder}
										onOpenPanel={(id) => openNotch(id === "reminders" ? "calendar" : id)}
										clipboard={textsOf(clipboardItems)}
									/>
								)}

								{showPanelTabs && (
									<div
										className="panel-tabs"
										role="group"
										aria-label={t("notch.tabs.label")}
										onClick={(e) => e.stopPropagation()}
									>
										{panelsHere.map((id) => (
											<button
												key={id}
												type="button"
												aria-current={id === bloomMode || undefined}
												ref={
													id === bloomMode
														? (tab) => tab?.scrollIntoView({ block: "nearest", inline: "center" })
														: undefined
												}
												onClick={() => setBloomMode(id)}
											>
												{panelName(id)}
											</button>
										))}
									</div>
								)}

								{/* A due reminder, a new screenshot, a notification or the greeting, in the
								    collapsed pill. */}
								<AnimatePresence onExitComplete={() => setCardOnScreen(cardOpenRef.current)}>
									{cardOpen && (
										<m.div
											key={
												dueReminder
													? dueReminder.id
													: shownCapture
														? "capture"
														: shownAppNotice
															? "app-notice"
															: "day"
											}
											className="panel-frame"
											onClick={(e) => e.stopPropagation()}
											initial={{ opacity: 0, y: 6 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, transition: { duration: 0.11 } }}
											transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
										>
											<ErrorBoundary name="card" fallback={null}>
												<Suspense>
													{dueReminder ? (
														<ReminderAlert
															reminder={dueReminder}
															onDone={() => reminders.done(dueReminder)}
															onSnooze={(minutes) => reminders.snooze(dueReminder, minutes)}
														/>
													) : shownCapture ? (
														<CaptureCard
															key={shownCapture.path}
															capture={shownCapture}
															onKeep={() => {
																// Full, the card waits.
																if (keepFile(shownCapture.path)) setCapture(null);
															}}
															onClose={() => setCapture(null)}
															onAnnotate={() => annotate(shownCapture.path)}
															onDragChange={(dragging) => {
																shelfSelfDragRef.current = dragging;
															}}
														/>
													) : shownAppNotice ? (
														<AppNoticeCard
															key={shownAppNotice.id}
															notice={shownAppNotice}
															onClose={() => setAppNotice(null)}
														/>
													) : (
														<DayCard
															weather={settingsWeatherEnabled || weatherPanelEnabled}
															clock24h={timeFormat24h}
															reminders={remindersEnabled ? reminders.list : null}
															onClose={() => setGreeting(false)}
														/>
													)}
												</Suspense>
											</ErrorBoundary>
										</m.div>
									)}
								</AnimatePresence>

								<AnimatePresence
									onExitComplete={() => setAgentAlertOnScreen(agentAlertRef.current !== null)}
								>
									{agentAlert && (
										<AgentAlert
											key="agent-live-activity"
											alert={agentAlert}
											sessions={agentAlerts.sessions}
											expanded={agentSessionsExpanded}
											onToggle={() => setAgentSessionsExpanded((expanded) => !expanded)}
											onFocus={agentAlerts.focus}
											onWidthChange={setAgentActivityFitWidth}
										/>
									)}
								</AnimatePresence>

								<AnimatePresence>
									{liveShown && (
										<LiveActivityPill
											key="live-activities-pill"
											items={liveActivities.items}
											expanded={liveExpanded}
											onToggle={() => setLiveExpanded((expanded) => !expanded)}
											onRespond={liveActivities.respond}
											onWidthChange={setLiveFitWidth}
										/>
									)}
								</AnimatePresence>

								{/* Download or copy progress in the collapsed pill. */}
								<AnimatePresence>
									{showTransfer && (
										<TransferProgress
											key="transfer-progress"
											transfer={transfers[0] ?? null}
											notice={transferNotice}
										/>
									)}
								</AnimatePresence>

								{/* A level changed with the keys. */}
								<AnimatePresence>
									{shownHud && (
										<m.div
											key="hud"
											className="island-hud"
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0 }}
											transition={springs.fade}
										>
											<HudRow hud={shownHud} onMixer={() => setIslandHud(null)} />
										</m.div>
									)}
								</AnimatePresence>

								{/* `bloom notify`, or the profile that has just come into effect. */}
								<AnimatePresence>
									{showNotice && (
										<m.div
											key={notice.id}
											className="island-notice"
											role="status"
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0 }}
											transition={springs.fade}
										>
											<span className="island-notice-title">{notice.title}</span>
											{notice.body && <span className="island-notice-body">{notice.body}</span>}
											{notice.undo && (
												<button
													type="button"
													className="meeting-join"
													onClick={(e) => {
														e.stopPropagation();
														setNotice(null);
														notice.undo?.();
													}}
												>
													{t("notch.clipboard.undo")}
												</button>
											)}
										</m.div>
									)}
								</AnimatePresence>

								{/* Device alert: a device connected or disconnected. A
								    click opens the Bluetooth view. */}
								<AnimatePresence
									// An alert arriving while the last one fades out keeps the
									// clock row hidden.
									onExitComplete={() => setDeviceAlertOnScreen(deviceAlertRef.current !== null)}
								>
									{bloomMode === "device" && deviceAlert && (
										<m.div
											className="device-alert"
											onClick={(e) => {
												e.stopPropagation();
												const usb = deviceAlert.usb;
												deviceAlertQueueRef.current = [];
												setDeviceAlert(null);
												// Bluetooth devices open their list; USB ones
												// have none, so the click just dismisses.
												if (usb) return;
												setIsOpen(true);
												setBloomMode("bluetooth");
											}}
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, transition: { duration: 0.12 } }}
											transition={{ duration: 0.2 }}
										>
											<Suspense>
												<DeviceArt
													art={deviceAlert.art}
													phase={deviceAlert.connected ? "play" : "leave"}
													runId={deviceAlert.runId}
													size={60}
												/>
											</Suspense>
											<div className="device-alert-text">
												<span className="device-alert-name">{deviceAlert.name}</span>
												<span className="device-alert-status">
													{deviceAlertStatus(
														deviceAlert.art,
														deviceAlert.connected,
														deviceAlert.usb
													)}
												</span>
											</div>
											{deviceAlert.connected && deviceAlert.buds ? (
												<DeviceBudsBattery buds={deviceAlert.buds} />
											) : (
												deviceAlert.connected &&
												deviceAlert.battery !== null && (
													<DeviceBatteryRing level={deviceAlert.battery} />
												)
											)}
										</m.div>
									)}
								</AnimatePresence>

								{/* Announcement Card */}
								<AnimatePresence>
									{bloomMode === "announcement" && announcement && !announcementDismissed && (
										<m.div
											className={`announcement-content severity-${announcement.severity}`}
											onClick={(e) => e.stopPropagation()}
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{
												opacity: 0,
												transition: { duration: 0.1 }
											}}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<div className="announcement-header">
												<div className="announcement-heading">
													<Megaphone size={14} className="announcement-icon" />
													<span className="announcement-title">{announcement.title}</span>
												</div>
												<button
													className="announcement-close"
													onClick={dismissAnnouncement}
													title={t("common.dismiss")}
												>
													<X size={13} strokeWidth={2.2} />
												</button>
											</div>
											{announcement.body && (
												<p className="announcement-body">{announcement.body}</p>
											)}
											{announcement.url && (
												<button
													className="announcement-link"
													onClick={() => openUrl(announcement.url!)}
												>
													{t("common.learnMore")}
												</button>
											)}
										</m.div>
									)}
								</AnimatePresence>

								{/* Calendar & Timer Split View */}
								<AnimatePresence>
									{settingsCalendarEnabled && isCalendarMode && (
										<m.div
											className="calendar-timer-content split-view"
											onClick={(e) =>
												e.stopPropagation()
											} /* Block mode switches when clicking inside */
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, transition: { duration: 0.11 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											<div className="calendar-column">
												<Calendar
													mondayFirst={calendarMondayFirst}
													month={calendarMonth}
													onMonthChange={setCalendarMonth}
													onPinChange={setNotchPinned}
													reminders={remindersEnabled ? reminders.list : undefined}
													picked={sideView === "reminders" ? pickedDay : null}
													draft={sideView === "reminders" ? draftDay : null}
													onPick={
														remindersEnabled
															? (day) => {
																	setSideTool("reminders");
																	setPickedDay(day);
																}
															: undefined
													}
												/>
											</div>

											{(settingsTimerEnabled || remindersEnabled) && (
												<div className="timer-column">
													{sideTools.length > 1 && (
														<div
															className="side-switch"
															role="group"
															style={{
																gridTemplateColumns: sideTools
																	.map((tool) => (tool === "garden" ? "28px" : "1fr"))
																	.join(" ")
															}}
														>
															{sideTools.map((tool) => (
																<button
																	key={tool}
																	type="button"
																	aria-pressed={sideView === tool}
																	aria-label={
																		tool === "garden" ? t("wire3c.island.garden") : undefined
																	}
																	title={tool === "garden" ? t("wire3c.island.garden") : undefined}
																	onClick={() => setSideTool(tool)}
																>
																	{tool === "garden" ? (
																		<Flower2 size={13} aria-hidden="true" />
																	) : (
																		t(`notch.calendar.${tool}`)
																	)}
																</button>
															))}
														</div>
													)}
													{sideView === "garden" ? (
														<Suspense fallback={null}>
															{growing((progress) => (
																<FocusGarden
																	progress={progress}
																	active={working && timerSet}
																	mondayFirst={calendarMondayFirst}
																	log={gardenLog}
																/>
															))}
														</Suspense>
													) : sideView === "reminders" ? (
														<RemindersList
															reminders={reminders.list}
															day={pickedDay}
															onDayChange={setPickedDay}
															onDraftDay={setDraftDay}
															onAdd={addReminder}
															onDone={reminders.done}
															onRemove={reminders.remove}
															onPinChange={setNotchPinned}
														/>
													) : (
														<div className={`timer-section-new state-${timerState}`}>
															<div className="timer-main">
																<div className="timer-status">
																	{isEditingTimer ? (
																		t("ui.app.typeToSetDuration")
																	) : pomodoro ? (
																		`${t(
																			pomodoro.phase === "work"
																				? "notch.pomodoro.work"
																				: pomodoro.phase === "short-break"
																					? "notch.pomodoro.shortBreak"
																					: "notch.pomodoro.longBreak"
																		)} · ${t("notch.pomodoro.round", { n: pomodoro.round, total: POMODORO_ROUNDS })}`
																	) : isTimerFinished ? (
																		t("notch.calendar.timesUp")
																	) : (
																		<TimerEnd
																			paused={timerState === "paused"}
																			hour24={timeFormat24h}
																			idle={t("notch.calendar.clickToEdit")}
																		/>
																	)}
																</div>

																<div
																	className={`timer-clock-row ${isEditingTimer ? "editing" : ""}`}
																>
																	<div
																		className={`timer-clock ${isEditingTimer && !timerEditValid ? "invalid" : ""}`}
																		onClick={beginTimerEdit}
																		title={
																			isTimerRunning
																				? undefined
																				: t("notch.calendar.clickToSetDuration")
																		}
																	>
																		<TimerDigits
																			typed={
																				isEditingTimer ? formatTimerDigits(timerEditDigits) : null
																			}
																			idle={isTimerFinished ? 0 : lastDurationSeconds}
																		/>
																	</div>
																	<span className="timer-edit-underline" aria-hidden="true" />
																	{isEditingTimer && (
																		<input
																			ref={timerInputCallbackRef}
																			className="timer-edit-input"
																			type="text"
																			inputMode="numeric"
																			aria-label={t(
																				"ui.app.setTimerDurationAsMinutesAndSecondsForExample1230"
																			)}
																			maxLength={5}
																			aria-invalid={!timerEditValid}
																			value={timerEditDigits}
																			onChange={(e) =>
																				setTimerEditDigits(
																					e.target.value.replace(/\D/g, "").slice(0, 5)
																				)
																			}
																			onKeyDown={(e) => {
																				if (e.key === "Enter") commitTimerEdit(true);
																				if (e.key === "Escape") {
																					e.preventDefault();
																					timerEditActiveRef.current = false;
																					setIsEditingTimer(false);
																				}
																			}}
																			onFocus={() => setNotchPinned(true)}
																			onBlur={() => {
																				commitTimerEdit(false);
																				setNotchPinned(false);
																			}}
																			onWheel={(e) => e.stopPropagation()}
																		/>
																	)}
																</div>
															</div>

															<div className="timer-controls-row">
																<button
																	type="button"
																	onClick={startPomodoro}
																	onMouseDown={(e) => e.preventDefault()}
																	className="timer-btn-pomodoro"
																	aria-pressed={pomodoro !== null}
																	aria-label={t("notch.pomodoro.start")}
																	title={t("notch.pomodoro.hint")}
																>
																	<TomatoIcon />
																</button>
																<button
																	onClick={handlePrimaryTimerAction}
																	onMouseDown={(e) => e.preventDefault()}
																	className="timer-btn-play"
																	title={primaryTimerLabel}
																>
																	{isTimerRunning ? (
																		<Pause size={14} strokeWidth={2} fill="currentColor" />
																	) : (
																		<Play size={14} strokeWidth={2} fill="currentColor" />
																	)}
																	<span>{primaryTimerLabel}</span>
																</button>
																<button
																	onClick={resetTimer}
																	className="timer-btn-reset"
																	disabled={!timerSet && !isTimerFinished}
																	title={t("notch.calendar.reset")}
																>
																	<RotateCcw size={14} strokeWidth={2.5} />
																</button>
															</div>

															<div className="timer-preset-group">
																{[5, 15, 25, 50].map((mins) => (
																	<button
																		key={mins}
																		onClick={() => startTimer(mins * 60)}
																		className={`timer-preset-segment ${lastDurationSeconds === mins * 60 && !isTimerFinished ? "active" : ""}`}
																	>
																		{t("notch.calendar.presetMinutes", { count: mins })}
																	</button>
																))}
															</div>
														</div>
													)}
												</div>
											)}
										</m.div>
									)}
								</AnimatePresence>

								{/* Shelf Panel */}
								<AnimatePresence>
									{bloomMode === "shelf" && (
										<m.div
											className="shelf-content"
											onClick={(e) => e.stopPropagation()}
											onWheel={handleShelfWheel}
											initial={{ opacity: 0 }}
											animate={{ opacity: 1 }}
											exit={{ opacity: 0, transition: { duration: 0.11 } }}
											transition={{ type: "spring", stiffness: 400, damping: 30 }}
										>
											{shelfNotice && <div className="shelf-notice">{shelfNotice}</div>}
											<UndoBar count={shelfRemoval.removing.length} onUndo={shelfRemoval.undo} />
											{shelfShown.length === 0 ? (
												<div className="shelf-empty">
													<span>{t("ui.app.dropFilesOrSelectedTextHere")}</span>
												</div>
											) : (
												<div
													className={`shelf-items-grid ${shelfOverflowing ? "overflowing" : ""}`}
													ref={shelfGridRef}
												>
													<AnimatePresence mode="popLayout" onExitComplete={measureShelfOverflow}>
														{shelfShown.map((item) => {
															const preview = item.path ? shelfThumbs[item.path] : undefined;
															const thumb = preview?.thumb;
															return (
																<m.div
																	key={item.id}
																	initial={
																		shelfNewIdsRef.current.has(item.id)
																			? { opacity: 0, scale: 0.82 }
																			: false
																	}
																	animate={{ opacity: 1, scale: 1 }}
																	exit={{
																		opacity: 0,
																		scale: 0.82,
																		transition: { duration: 0.16, ease: "easeOut" }
																	}}
																	transition={{
																		type: "spring",
																		stiffness: 520,
																		damping: 38,
																		mass: 0.7
																	}}
																	tabIndex={0}
																	onKeyDown={(e) => {
																		if (e.target !== e.currentTarget) return;
																		if (e.key === " " && item.path) lookAt(item.path);
																		else if (e.key === "Enter") openShelfItem(item);
																		else return;
																		e.preventDefault();
																		e.stopPropagation();
																	}}
																	className={`shelf-tile ${item.type === "text" || (!thumb && preview?.text) ? "is-text" : ""} ${shelfBarShown && shelfPicked.includes(item.id) ? "is-picked" : ""}`}
																	title={
																		item.type === "text" ? item.text?.slice(0, 1000) : item.path
																	}
																	onPointerDown={(e) => handleShelfPointerDown(e, item)}
																	onPointerMove={(e) => handleShelfPointerMove(e, item)}
																	onClick={(e) => handleShelfTileClick(e, item)}
																>
																	<div className="shelf-tile-preview">
																		{item.type === "text" ? (
																			<div className="shelf-tile-text">
																				<Type
																					size={11}
																					strokeWidth={2}
																					className="shelf-tile-text-icon"
																				/>
																				<span className="shelf-tile-text-body">{item.text}</span>
																			</div>
																		) : !thumb && preview?.text ? (
																			// A document or text file: its opening text,
																			// marked with its type's icon.
																			<div className="shelf-tile-text">
																				<ShelfTypeIcon
																					name={item.name}
																					folder={false}
																					size={11}
																					className="shelf-tile-text-icon"
																				/>
																				<span className="shelf-tile-text-body">{preview.text}</span>
																			</div>
																		) : (
																			<>
																				<div className="shelf-tile-placeholder">
																					{preview && !thumb ? (
																						<ShelfTypeIcon
																							name={item.name}
																							folder={preview.folder}
																						/>
																					) : null}
																				</div>
																				{thumb ? (
																					<img src={thumb} alt="" draggable={false} />
																				) : null}
																			</>
																		)}
																	</div>
																	<span className="shelf-tile-name">
																		{item.type === "text"
																			? t("ui.app.textValue1Chars", {
																					value1: item.text?.length ?? 0
																				})
																			: item.name}
																	</span>
																	{item.path && (
																		<button
																			type="button"
																			className="shelf-tile-look"
																			aria-label={t("island5c.shelf.look", { name: item.name })}
																			title={t("island5c.look.title")}
																			onClick={(e) => {
																				e.stopPropagation();
																				lookAt(item.path!);
																			}}
																		>
																			<Eye size={11} strokeWidth={2.4} />
																		</button>
																	)}
																	<button
																		className="shelf-tile-remove"
																		title={t("ui.app.removeFromShelf")}
																		onClick={(e) => {
																			e.stopPropagation();
																			if (item.type === "text") shelfRemoval.remove(item.id);
																			else removeShelfItem(item.id);
																		}}
																	>
																		<X size={11} strokeWidth={2.5} />
																	</button>
																</m.div>
															);
														})}
													</AnimatePresence>
												</div>
											)}
											{shelfBarShown && (
												<div
													className="shelf-actions"
													role="group"
													aria-label={t("wire3c.island.shelf.label")}
													aria-busy={shelfBusy}
													title={t("wire3c.island.shelf.pick")}
												>
													{shelfConverting ? (
														<>
															<button
																type="button"
																data-escape
																aria-label={t("wire3c.island.shelf.back")}
																onClick={() => setShelfConverting(false)}
															>
																<ChevronLeft size={12} />
															</button>
															{(["png", "jpg", "webp"] as const).map((format) => (
																<button
																	key={format}
																	type="button"
																	onClick={() => void convertShelf(format)}
																>
																	{format.toUpperCase()}
																</button>
															))}
															<button
																type="button"
																title={t("wire3c.island.shelf.cleanHint")}
																onClick={() => void convertShelf()}
															>
																{t("wire3c.island.shelf.clean")}
															</button>
														</>
													) : (
														<>
															<button
																type="button"
																disabled={shelfBusy}
																title={t("wire3c.island.shelf.zipHint")}
																onClick={() => void zipShelf()}
															>
																<FileArchive size={12} aria-hidden="true" /> ZIP
															</button>
															<button
																type="button"
																disabled={shelfBusy || !shelfImages.length}
																title={t("wire3c.island.shelf.convertHint")}
																onClick={() => setShelfConverting(true)}
															>
																<ImageDown size={12} aria-hidden="true" />{" "}
																{t("wire3c.island.shelf.convert")}
															</button>
															<button
																type="button"
																disabled={shelfBusy}
																aria-label={t("wire3c.island.shelf.hash")}
																title={t("wire3c.island.shelf.hash")}
																onClick={() => void hashShelf()}
															>
																<Fingerprint size={13} aria-hidden="true" />
															</button>
															<button
																type="button"
																disabled={shelfBusy || shelfPaths.length !== 1}
																aria-label={t("wire3c.island.shelf.base64")}
																title={t("wire3c.island.shelf.base64")}
																onClick={() => void base64Shelf()}
															>
																<Binary size={13} aria-hidden="true" />
															</button>
															<button
																type="button"
																disabled={shelfBusy}
																title={t("wire3c.island.shelf.shareHint")}
																onClick={() => void shareShelf()}
															>
																<Share2 size={12} aria-hidden="true" />{" "}
																{t("wire3c.island.shelf.share")}
															</button>
														</>
													)}
												</div>
											)}
										</m.div>
									)}
								</AnimatePresence>
							</m.div>
						)}
					</AnimatePresence>
				</m.div>
				<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
					{agentBubbleVisible && (
						<m.button
							ref={agentBubbleRef}
							type="button"
							className={`activity-bubble agent-bubble kind-${visibleUnread[0].kind}`}
							style={{ ...bubblePlace(countSide), ...marginOf(countSide, agentGap) }}
							initial={{ opacity: 0 }}
							animate={{ opacity: agentBubbleRevealed ? 1 : 0 }}
							exit={{ opacity: 0 }}
							onAnimationComplete={() => reportNotchRect.current()}
							aria-label={tCount("agentActivity.unreadBadge", visibleUnread.length)}
							title={tCount("agentActivity.unreadBadge", visibleUnread.length)}
							onClick={(event) => {
								event.stopPropagation();
								agentAlerts.focus(visibleUnread[0]);
							}}
						>
							<AgentLogo agent={visibleUnread[0].agent} />
							<span>{visibleUnread.length}</span>
						</m.button>
					)}
				</AnimatePresence>
				{/* The shelf's items, as a bubble on the left of the collapsed pill */}
				<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
					{showShelfBubble && (
						<m.button
							key="shelf-bubble"
							ref={shelfBubbleRef}
							type="button"
							className={`activity-bubble shelf-bubble ${isHovered ? "expanded" : ""}`}
							aria-label={tCount("ui.app.openShelfCount", shelfShown.length)}
							// Anchored at the pill's centre, offset past its left edge.
							style={bubblePlace(countSide)}
							initial={{ opacity: 0, scale: 0.4, x: countAway, ...marginOf(countSide, shelfGap) }}
							animate={{
								...(shelfBubbleRevealed
									? { opacity: 1, scale: 1, x: 0 }
									: { opacity: 0, scale: 0.4, x: countAway }),
								...marginOf(countSide, shelfGap)
							}}
							exit={{ opacity: 0, scale: 0.4, x: countAway }}
							transition={{ default: springs.box, opacity: springs.fade }}
							onAnimationComplete={() => reportNotchRect.current()}
							onClick={(e) => {
								e.stopPropagation();
								setIsHovered(true);
								openNotch("shelf");
							}}
						>
							<Inbox size={12} strokeWidth={2.4} />
							<span>{shelfShown.length}</span>
						</m.button>
					)}
				</AnimatePresence>
				{/* Music moves beside the pill while a timer or agent holds it. */}
				<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
					{showMusicBubble && (
						<m.button
							key="music-bubble"
							ref={musicBubbleRef}
							type="button"
							className={`activity-bubble ${isHovered ? "expanded" : ""}`}
							aria-label={
								mediaInfo.title
									? t("ui.app.openMusicValue1", { value1: mediaInfo.title })
									: t("ui.app.openMusic")
							}
							// Anchored at the pill's centre, offset past its right edge.
							style={bubblePlace(musicSide)}
							initial={{ opacity: 0, scale: 0.4, x: musicAway, ...marginOf(musicSide, musicGap) }}
							animate={{
								...(musicBubbleRevealed
									? { opacity: 1, scale: 1, x: 0 }
									: { opacity: 0, scale: 0.4, x: musicAway }),
								...marginOf(musicSide, musicGap)
							}}
							exit={{ opacity: 0, scale: 0.4, x: musicAway }}
							transition={{ default: springs.box, opacity: springs.fade }}
							onAnimationComplete={() => reportNotchRect.current()}
							onClick={(e) => {
								e.stopPropagation();
								setIsHovered(true);
								openNotch("music");
							}}
						>
							{settingsAlbumArtEnabled && albumArtUrl ? (
								<img src={albumArtUrl} alt="" draggable={false} />
							) : sourceAppIcon ? (
								<img src={sourceAppIcon} alt="" className="media-source-logo" draggable={false} />
							) : (
								<MusicNoteIcon size={16} />
							)}
						</m.button>
					)}
				</AnimatePresence>
				{/* The other pill of the two: what it has is what the first one does not say. */}
				<AnimatePresence onExitComplete={() => reportNotchRect.current()}>
					{satellite && (
						<m.button
							key="satellite"
							type="button"
							className="island-satellite"
							aria-label={
								satellite === "music"
									? t("ui.app.openMusic")
									: satellite === "weather"
										? `${weatherCondition}, ${temperature}°`
										: undefined
							}
							style={{ ...bubblePlace("left"), width: SATELLITE_WIDTH }}
							initial={{ opacity: 0, x: -SATELLITE_WIDTH / 2, marginLeft: besidePill }}
							animate={{ opacity: 1, x: 0, marginLeft: besidePill }}
							exit={{ opacity: 0, x: -SATELLITE_WIDTH / 2 }}
							transition={{ default: springs.box, opacity: springs.fade }}
							onAnimationComplete={() => reportNotchRect.current()}
							onMouseEnter={() => setIsNotchHovered(true)}
							onMouseLeave={() => setIsNotchHovered(false)}
							onContextMenu={openMenu}
							onClick={(e) => {
								e.stopPropagation();
								const to = satellite === "weather" ? "weather" : "calendar";
								if (satellite === "music") openNotch("music");
								else openNotch(panelAvailable(to) ? to : openingPanel());
							}}
						>
							<EdgeSurface
								edge="top"
								closedBottom
								followPointer
								reflective={edgeShineEnabled}
								resolutionScale={scale}
							/>
							{satellite === "music" ? (
								<>
									{settingsAlbumArtEnabled && albumArtUrl ? (
										<img src={albumArtUrl} alt="" draggable={false} />
									) : sourceAppIcon ? (
										<img
											src={sourceAppIcon}
											alt=""
											className="media-source-logo"
											draggable={false}
										/>
									) : (
										<MusicNoteIcon size={16} />
									)}
									{settingsVisualizerEnabled && <Visualizer isPlaying={isPlaying} />}
								</>
							) : satellite === "clock" ? (
								<NotchClock face="classic" hour24={timeFormat24h} />
							) : satellite === "weather" ? (
								<>
									<WeatherIcon size={13} strokeWidth={2.2} aria-hidden="true" />
									{temperature}°
								</>
							) : (
								<ShortDate />
							)}
						</m.button>
					)}
				</AnimatePresence>
			</div>
			<AnimatePresence
				onExitComplete={() => {
					if (menuRef.current) return;
					menuRect.current = null;
					reportNotchRect.current();
				}}
			>
				{menu && (
					<DockMenu
						key="island-menu"
						label={t("notch.menu.label")}
						x={menu.x}
						top={menu.top}
						groups={menuGroups(menu.notice)}
						borrowKeyboard={borrowKeyboard}
						onClose={closeMenu}
						onLayout={(rect) => {
							menuRect.current = rect;
							reportNotchRect.current();
						}}
					/>
				)}
			</AnimatePresence>
		</div>
	);
	return (
		<ArtworkContext.Provider value={albumArtUrl ?? undefined}>{screen}</ArtworkContext.Provider>
	);
}

export default App;
