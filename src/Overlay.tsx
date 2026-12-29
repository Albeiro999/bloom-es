import {
	StrictMode,
	Suspense,
	lazy,
	useState,
	useEffect,
	useRef,
	useCallback,
	useLayoutEffect,
	useMemo,
	useReducer,
	type CSSProperties
} from "react";
import { createRoot } from "react-dom/client";
import { emit, emitTo } from "@tauri-apps/api/event";
import { listen } from "./tauriEvent";
import { useBatterySaver } from "./hooks/useBatterySaver";
import { invoke } from "@tauri-apps/api/core";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { useWindowMonitorContext } from "./hooks/useWindowMonitorContext";
import { useTrailingThrottle } from "./hooks/useTrailingThrottle";
import { getVersion } from "@tauri-apps/api/app";
import { getBootSettings } from "./hooks/settingsBus";
import { fillMirror } from "./hooks/settingsMirror";
import { hasNews } from "./updater";
import { t, initI18n, resolveLanguage, setLocale, useTranslation } from "./i18n";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { FLOWERS_KEY, parseFlowers } from "./bloomIcons/flowers";
import { parseIconStyle, parseIconTone } from "./dockIconStyle";
import type { IconLook } from "./search/ProgramIcon";
import "./Overlay.css";
import { isTouch, watchTouch } from "./touch";
import { BrightnessHud, MIXER_MAX_WIDTH, VolumeHud } from "./components/HudCard";
import { initTheme } from "./theme";
import { useSettingBool } from "./hooks/useSettingStore";
import { Presence, type Leave } from "./components/Presence";
import { AltTabOverlay } from "./components/AltTabOverlay";
import { ErrorBoundary, StartOver } from "./components/ErrorBoundary";
import {
	createIslandHandover,
	HUD_EDGE_KEY,
	HUD_LAYOUT_KEY,
	HUD_METER_KEY,
	hudLook,
	isFloating,
	ISLAND_HUD_EVENT,
	ISLAND_HUD_MIXER_EVENT,
	ISLAND_HUD_SHOWN_EVENT,
	islandOf,
	parseHudEdge,
	parseHudLayout,
	parseHudMeter,
	type HudEdge,
	type HudLayoutId,
	type HudMeter,
	type IslandHud
} from "./hudLayout";
import {
	createRegionSender,
	measureElements,
	onPixelRatioChange,
	type RegionRect
} from "./windowRegion";
import {
	asHudSide,
	BRIGHTNESS_POSITION_KEY,
	DEFAULT_BRIGHTNESS_SIDE,
	DEFAULT_VOLUME_SIDE,
	fitHudsToLayout,
	geometryRetryDelay,
	hideHud,
	hidingVolumeClosesMixer,
	HUD_CARD_WIDTH,
	hudDisplay,
	hudHomeZones,
	hudLayout,
	HUDS,
	hoverWanted,
	layoutKeeps,
	levelBefore,
	hudSlotOffsets,
	nextGeometry,
	NO_GEOMETRY,
	NO_HUDS,
	NO_LEVEL_BEFORE,
	parseBloomScale,
	sameHuds,
	showHud,
	showingClosesMixer,
	VOLUME_POSITION_KEY,
	type Hud,
	type HudLayout,
	type HudSide,
	type HudVisibility,
	type LevelBefore
} from "./hudSide";

// ─── Volume, with the mixer ─────────────────────────────────────────────────

interface AudioSession {
	pid: number;
	name: string;
	process_path: string | null;
	volume: number;
	is_muted: boolean;
}

// The catalog of Bloom icons is heavy: it only loads with the mixer.
const ProgramIcon = lazy(() =>
	import("./search/ProgramIcon").then((module) => ({ default: module.ProgramIcon }))
);

// Only a new installation sees it, and it brings the same catalog.
const BloomFlower = lazy(() =>
	import("./components/BloomFlower").then((module) => ({ default: module.BloomFlower }))
);

// Only a new installation sees it, and it brings the same catalog.
const Onboarding = lazy(() =>
	import("./components/Onboarding").then((module) => ({ default: module.Onboarding }))
);

// Last fetched session list, so reopening the mixer renders at the right width
// immediately instead of growing out of the empty-state width.
let lastKnownSessions: AudioSession[] = [];

// What each speaker brings back from 0, by pid. No program has pid 0: that one
// is the general volume.
const GENERAL = 0;
const levelsBefore = new Map<number, LevelBefore>();
const beforeOf = (pid: number) => levelsBefore.get(pid) ?? NO_LEVEL_BEFORE;
const noteLevel = (pid: number, from: number, to: number, grabbed?: number) =>
	levelsBefore.set(pid, levelBefore(beforeOf(pid), from, to, performance.now(), grabbed));

interface VolumeMixerHudProps {
	/** 0 to 1. */
	volume: number;
	isMuted: boolean;
	onVolumeChange: (volume: number) => void;
	onMuteToggle: () => void;
	mixerExpanded: boolean;
	onMixerExpandedChange: (expanded: boolean) => void;
	onHold: (held: boolean) => void;
	side: HudSide;
	offset: number;
	/** The shape of the card, and how it is drawn. */
	drawing: HudDrawing;
	leave: Leave;
}

interface HudDrawing {
	layout: HudLayoutId;
	meter: HudMeter;
	capsuleEdge: HudEdge;
	scale: number;
}

/** The volume card, and the volume of each program while its mixer is open. */
function VolumeMixerHud({
	volume,
	isMuted,
	onVolumeChange,
	onMuteToggle,
	mixerExpanded,
	onMixerExpandedChange,
	onHold,
	side,
	offset,
	drawing,
	leave
}: VolumeMixerHudProps) {
	useTranslation();
	const shellRef = useRef<HTMLDivElement>(null);
	const [sessions, setSessions] = useState<AudioSession[]>(lastKnownSessions);
	const [sessionsLoaded, setSessionsLoaded] = useState(false);
	const [sessionsError, setSessionsError] = useState(false);
	const [iconLook, setIconLook] = useState<IconLook | null>(null);
	// When each program was last changed here: a reading made meanwhile is old.
	const changedAtRef = useRef(new Map<number, number>());

	const refreshSessions = useCallback(() => {
		const askedAt = performance.now();
		invoke<AudioSession[]>("get_audio_sessions")
			.then((list) => {
				lastKnownSessions = list;
				const isOld = (pid: number) => (changedAtRef.current.get(pid) ?? 0) + 250 > askedAt;
				for (const { pid, volume } of list) {
					if (!isOld(pid)) noteLevel(pid, volume * 100, volume * 100);
				}
				setSessions((previous) =>
					list.map((session) => {
						const local = previous.find((s) => s.pid === session.pid);
						return local && isOld(session.pid)
							? { ...session, volume: local.volume, is_muted: local.is_muted }
							: session;
					})
				);
				setSessionsLoaded(true);
				setSessionsError(false);
			})
			.catch(() => {
				setSessionsLoaded(true);
				setSessionsError(true);
			});
	}, []);

	useEffect(() => {
		if (!mixerExpanded) return;
		refreshSessions();
		const interval = setInterval(refreshSessions, 2000);
		return () => clearInterval(interval);
	}, [mixerExpanded, refreshSessions]);

	// The programs look as they do in the Dock.
	useEffect(() => {
		if (!mixerExpanded) return;
		let current = true;
		invoke<Record<string, string>>("get_custom_icons")
			.catch(() => ({}))
			.then((custom) => {
				if (!current) return;
				setIconLook({
					style: parseIconStyle(localStorage.getItem("bloom-dock-icon-style")),
					tone: parseIconTone(localStorage.getItem("bloom-dock-icon-tone")),
					custom,
					flowers: parseFlowers(localStorage.getItem(FLOWERS_KEY))
				});
			});
		return () => {
			current = false;
		};
	}, [mixerExpanded]);

	// Report the shell bounds (card + open mixer) so the mouse hook keeps the
	// whole card clickable and closes it as soon as the cursor leaves. The cards
	// that float are reported by OverlayApp, open or not.
	const reports = mixerExpanded && !isFloating(hudLook(drawing.layout, true));
	const expandedRef = useRef(reports);
	useEffect(() => {
		expandedRef.current = reports;
	}, [reports]);

	const reportPanelBounds = useCallback(() => {
		if (!expandedRef.current) return;
		const el = shellRef.current;
		if (!el) return;
		const rect = el.getBoundingClientRect();
		invoke("set_volume_mixer_rect", {
			x: rect.x,
			y: rect.y,
			width: rect.width,
			height: rect.height,
			scale: window.devicePixelRatio
		}).catch(() => {});
	}, []);

	useLayoutEffect(() => {
		if (!reports) return;
		expandedRef.current = true;
		reportPanelBounds();
		const el = shellRef.current;
		const observer = el ? new ResizeObserver(reportPanelBounds) : null;
		if (el && observer) observer.observe(el);
		return () => {
			observer?.disconnect();
			invoke("clear_volume_mixer_rect").catch(() => {});
		};
	}, [reports, reportPanelBounds]);

	// Moving the HUD to the other edge or slot doesn't resize the card, so
	// report the open card's new bounds here (a no-op while the mixer is closed).
	useLayoutEffect(() => {
		reportPanelBounds();
	}, [side, offset, reportPanelBounds]);

	// Slider drags fire many times per second. Coalesce into one backend call
	// per ~60ms and always flush the final value, so releasing quickly doesn't
	// leave the backend (and the next poll) snapped back to a stale volume.
	const pendingAppVolumes = useRef<Map<number, number>>(new Map());
	const appVolumeFlushRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const flushAppVolumes = useCallback(() => {
		appVolumeFlushRef.current = null;
		const pending = pendingAppVolumes.current;
		pendingAppVolumes.current = new Map();
		pending.forEach((level, pid) => {
			invoke("set_app_volume", { pid, volume: level }).catch(() => {});
		});
	}, []);

	const changeSession = (pid: number, change: Partial<AudioSession>) => {
		changedAtRef.current.set(pid, performance.now());
		setSessions((previous) => previous.map((s) => (s.pid === pid ? { ...s, ...change } : s)));
	};

	const handleAppVolumeChange = (pid: number, percent: number, grabbed?: number) => {
		const session = sessions.find((s) => s.pid === pid);
		if (session) noteLevel(pid, session.volume * 100, percent, grabbed);
		changeSession(pid, { volume: percent / 100, ...(percent > 0 && { is_muted: false }) });
		pendingAppVolumes.current.set(pid, percent / 100);
		appVolumeFlushRef.current ??= setTimeout(flushAppVolumes, 60);
	};

	// Send anything still queued when the panel goes away.
	useEffect(
		() => () => {
			if (appVolumeFlushRef.current !== null) {
				clearTimeout(appVolumeFlushRef.current);
				flushAppVolumes();
			}
		},
		[flushAppVolumes]
	);

	const handleAppMuteToggle = (pid: number) => {
		const session = sessions.find((s) => s.pid === pid);
		// At 0 there is nothing to unmute: the level it had comes back.
		if (session?.volume === 0) return handleAppVolumeChange(pid, beforeOf(pid).percent);
		const muted = !session?.is_muted;
		changeSession(pid, { is_muted: muted });
		invoke("set_app_mute", { pid, muted }).catch(() => {});
	};

	return (
		<VolumeHud
			{...drawing}
			side={side}
			offset={offset}
			leave={leave}
			onHold={onHold}
			percent={volume * 100}
			muted={isMuted}
			onPercent={(percent, grabbed) => {
				noteLevel(GENERAL, volume * 100, percent, grabbed);
				onVolumeChange(percent / 100);
			}}
			onToggleMute={onMuteToggle}
			mixerOpen={mixerExpanded}
			onMixerOpen={onMixerExpandedChange}
			apps={sessions.map((session) => ({
				id: session.pid,
				name: session.name,
				percent: session.volume * 100,
				muted: session.is_muted,
				icon:
					session.process_path && iconLook ? (
						<Suspense>
							<ProgramIcon
								app={{
									name: session.name,
									path: session.process_path,
									icon: null,
									is_running: true
								}}
								look={iconLook}
							/>
						</Suspense>
					) : null
			}))}
			note={t(
				!sessionsLoaded
					? "overlay.volume.loading"
					: sessionsError
						? "overlay.volume.sessionsError"
						: "overlay.volume.noApps"
			)}
			onAppPercent={handleAppVolumeChange}
			onAppMute={handleAppMuteToggle}
			shellRef={shellRef}
		/>
	);
}

const BOTH_HUDS: HudVisibility = { volume: true, brightness: true };

// ─── Splash ─────────────────────────────────────────────────────────────────

/** A window that the Dock minimized, on its way to its icon: both boxes in physical pixels
 * of the display. */
interface MinimizeFlight {
	image: string;
	from: RegionRect;
	to: RegionRect;
}
const FLIGHT_MS = 240;

function FlyingWindow({ flight, onDone }: { flight: MinimizeFlight; onDone: () => void }) {
	const { image, from, to } = flight;
	const ref = useRef<HTMLImageElement>(null);
	const done = useRef(onDone);
	done.current = onDone;
	const ratio = window.devicePixelRatio;
	useEffect(() => {
		const picture = ref.current!;
		let gone = false;
		const fly = () => {
			if (gone) return;
			const scale = Math.min(to.width / from.width, to.height / from.height);
			const x = (to.x + to.width / 2 - (from.x + from.width / 2)) / ratio;
			const y = (to.y + to.height / 2 - (from.y + from.height / 2)) / ratio;
			const end = `translate(${x}px, ${y}px) scale(${scale})`;
			picture.animate(
				[
					{ transform: "none", opacity: 1 },
					{ opacity: 0.9, offset: 0.7 },
					{ transform: end, opacity: 0 }
				],
				{ duration: FLIGHT_MS, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "forwards" }
			).onfinish = () => done.current();
		};
		// Without its picture there is nothing to see fly.
		picture.decode().then(fly, () => {
			if (!gone) done.current();
		});
		return () => {
			gone = true;
		};
	}, []);
	return (
		<img
			ref={ref}
			src={image}
			alt=""
			className="flying-window"
			style={{
				left: from.x / ratio,
				top: from.y / ratio,
				width: from.width / ratio,
				height: from.height / ratio
			}}
		/>
	);
}

/** How long the splash lasts, in ms. Its animations are in Overlay.css. */
const SPLASH_MS = 2700;
/** When the Island and the Dock are called. They take half a second or more to
 * come out, and by then the flower is where the Island starts. */
const ISLAND_MS = 1900;
/** A pointer that rests on the edge this long is not there for the bar: a mouse shared
 * between two PCs waits on it while it is on the other one. */
const PARKED_MS = 6000;
/** And one that a finger touched, which does not stay over it as the mouse does. */
const TOUCHED_MS = 6000;

/** The first start of a new version: Bloom's flower opens, and goes up to become the Island. */
function Splash({ scale }: { scale: number }) {
	return (
		<div className="splash-screen" style={{ "--scale": scale } as CSSProperties}>
			<div className="splash-flower">
				<Suspense>
					<BloomFlower />
				</Suspense>
			</div>
			<p className="splash-name">Bloom Plus</p>
		</div>
	);
}

// ─── Main Overlay Component ─────────────────────────────────────────────────

function OverlayApp() {
	useTranslation();
	const monitorContext = useWindowMonitorContext();
	// Splash, updater and onboarding belong to the primary display's overlay;
	// overlays on other displays only ever show the HUDs. The base overlay is
	// bound to the primary display at startup, so it may act before the first
	// monitor context arrives and never misses early updater events.
	const isPrimaryOverlay = monitorContext
		? monitorContext.is_primary
		: getCurrentWebviewWindow().label === "overlay";

	useEffect(() => {
		return initTheme();
	}, []);

	const circadian = useSettingBool("bloom-circadian-enabled", false);
	const weatherTinted = useSettingBool("bloom-weather-tint-enabled", false);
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

	// Splash, update and onboarding each take over the overlay; "hud" is the
	// normal screen, where the volume and brightness HUDs come and go.
	type Screen = "hud" | "splash" | "updating" | "onboarding";
	const [screen, setScreen] = useState<Screen>("hud");
	const screenRef = useRef(screen);
	screenRef.current = screen;
	useBatterySaver();
	// The window the Dock asks to see at real size (live peek).
	const [peek, setPeek] = useState<number | null>(null);
	const peeking = peek !== null && screen === "hud" && isPrimaryOverlay;
	// Alt+Tab and the windows that fly to the Dock. Rust gives this window the whole display
	// before it tells of either, and puts it back after; showing it is up to the page.
	const [switching, setSwitching] = useState(false);
	const [flights, setFlights] = useState<(MinimizeFlight & { id: number })[]>([]);
	const spread = switching || flights.length > 0;
	useEffect(() => {
		let id = 0;
		const unlisten = listen<MinimizeFlight>("bloom-minimize-fly", ({ payload }) => {
			const flight = { ...payload, id: ++id };
			setFlights((all) => [...all, flight]);
		});
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, []);
	// Which HUDs are on screen. Each shows and hides on its own (see
	// `showHud`). `hudsRef` changes with the state, in `applyHuds`, so an
	// event right behind another sees its change.
	const [huds, setHuds] = useState<HudVisibility>(NO_HUDS);
	const hudsRef = useRef<HudVisibility>(NO_HUDS);
	// The HUD shown last: the one that stays if the HUDs move to opposite
	// edges while both are on screen.
	const lastShownHudRef = useRef<Hud>("volume");
	// The mouse hook's edge hovers under way: started and not yet ended,
	// whether or not they showed their HUD (see `hoverWanted`).
	const hoveredRef = useRef<HudVisibility>(NO_HUDS);
	const [updateStatus, setUpdateStatus] = useState<string>("checking");
	const [updateProgress, setUpdateProgress] = useState(0);

	// Volume state
	const [volume, setVolume] = useState(0.5);
	const volumeRef = useRef(volume);
	volumeRef.current = volume;
	const [isMuted, setIsMuted] = useState(false);
	const [mixerExpanded, setMixerExpanded] = useState(false);
	const [volumeOverlayEnabled, setVolumeOverlayEnabled] = useState(
		() => localStorage.getItem("bloom-volume-overlay-enabled") !== "false"
	);

	// Brightness state
	const [brightness, setBrightness] = useState(50);
	const [brightnessOverlayEnabled, setBrightnessOverlayEnabled] = useState(
		() => localStorage.getItem("bloom-brightness-overlay-enabled") !== "false"
	);
	// Edge hover settings are applied by the mouse hook, which only starts a
	// hover for a HUD that can claim its edge (see the edge hover listeners).

	// The shape of the cards (see hudLayout.ts).
	const [hudShape, setHudShape] = useState(() =>
		parseHudLayout(localStorage.getItem(HUD_LAYOUT_KEY))
	);
	const [hudMeter, setHudMeter] = useState(() =>
		parseHudMeter(localStorage.getItem(HUD_METER_KEY))
	);
	const [capsuleEdge, setCapsuleEdge] = useState(() =>
		parseHudEdge(localStorage.getItem(HUD_EDGE_KEY))
	);

	// The screen edge each HUD hangs from.
	const [volumeSide, setVolumeSide] = useState<HudSide>(() =>
		asHudSide(localStorage.getItem(VOLUME_POSITION_KEY), DEFAULT_VOLUME_SIDE)
	);
	const [brightnessSide, setBrightnessSide] = useState<HudSide>(() =>
		asHudSide(localStorage.getItem(BRIGHTNESS_POSITION_KEY), DEFAULT_BRIGHTNESS_SIDE)
	);
	// The layout (see `hudLayout`), for the event listeners, which outlive a
	// render; set where the layout is worked out, from the monitor geometry.
	const layoutRef = useRef<HudLayout>("opposite");

	// Shared state
	// `bloom-scale` exactly as the mouse hook reads it (see `parseBloomScale`),
	// so the HUDs are drawn and stacked where they are hit-tested.
	const [scale, setScale] = useState(() =>
		parseBloomScale(localStorage.getItem("bloom-scale") ?? undefined)
	);
	// Each HUD's own hide timer.
	const hideTimersRef = useRef<Record<Hud, ReturnType<typeof setTimeout> | null>>({
		volume: null,
		brightness: null
	});
	// The HUD the pointer is pressing: it stays until it is let go.
	const heldHudRef = useRef<Hud | null>(null);
	// When each HUD was last changed here. What the system reports right after
	// is an echo of an earlier step and would pull the bar back.
	const changedHereRef = useRef<Record<Hud, number>>({ volume: -Infinity, brightness: -Infinity });
	const isEcho = (hud: Hud) => performance.now() - changedHereRef.current[hud] < 150;
	const hideWindowTimeoutRef = useRef<any>(null);
	const splashActiveRef = useRef(false);
	const mixerExpandedRef = useRef(false);
	const onboardingActiveRef = useRef(false);
	// A new installation starts straight with the welcome, and its flower.
	const [firstWelcome, setFirstWelcome] = useState(false);
	const [onboardingRegion, setOnboardingRegion] = useState<RegionRect[]>([]);
	// The welcome brings both HUDs out while it explains them.
	const [tryingHuds, setTryingHuds] = useState(false);
	const tryingHudsRef = useRef(false);
	tryingHudsRef.current = tryingHuds;
	// The welcome tells about the ones at the sides, both at once.
	const cardLayout = tryingHuds ? "side-reflective" : hudShape;
	const floating = isFloating(hudLook(cardLayout, mixerExpanded));
	const floatingRef = useRef(floating);
	floatingRef.current = floating;

	// ── HUD Visibility ──
	const clearHideTimer = useCallback((hud: Hud) => {
		const timer = hideTimersRef.current[hud];
		if (timer !== null) clearTimeout(timer);
		hideTimersRef.current[hud] = null;
	}, []);

	const collapseMixer = useCallback(() => {
		mixerExpandedRef.current = false;
		setMixerExpanded(false);
	}, []);

	// The only writer of HUD visibility. A HUD that goes away drops its hide
	// timer and the pointer's hold, so nothing left over from before can hide it,
	// or keep it for good, once it is back.
	// Centred on a shared edge, a volume HUD going away closes its mixer at
	// once, so it can't spread over the brightness HUD taking its place.
	const applyHuds = useCallback(
		(next: HudVisibility) => {
			const previous = hudsRef.current;
			if (sameHuds(previous, next)) return;
			if (hidingVolumeClosesMixer(previous, next, layoutRef.current, mixerExpandedRef.current)) {
				collapseMixer();
			}
			for (const hud of HUDS) {
				if (!previous[hud] || next[hud]) continue;
				clearHideTimer(hud);
				if (heldHudRef.current === hud) heldHudRef.current = null;
			}
			hudsRef.current = next;
			setHuds(next);
		},
		[clearHideTimer, collapseMixer]
	);

	const showHudNow = useCallback(
		(hud: Hud) => {
			// Volume back while its exit with the mixer open still runs: the
			// exit is cancelled, so its collapse never comes. Close the mixer
			// now, or it would pin the returning HUD with no timer to hide it.
			if (showingClosesMixer(hudsRef.current, hud, mixerExpandedRef.current)) collapseMixer();
			lastShownHudRef.current = hud;
			applyHuds(showHud(hudsRef.current, hud, layoutRef.current));
		},
		[applyHuds, collapseMixer]
	);

	const hideHudNow = useCallback(
		(hud: Hud) => applyHuds(hideHud(hudsRef.current, hud)),
		[applyHuds]
	);

	// For the screens that take over the overlay.
	const hideAllHuds = useCallback(() => {
		for (const hud of HUDS) clearHideTimer(hud);
		applyHuds(NO_HUDS);
	}, [applyHuds, clearHideTimer]);

	const touchedAtRef = useRef(-Infinity);
	const scheduleHide = useCallback(
		(hud: Hud, delay: number) => {
			clearHideTimer(hud);
			if (heldHudRef.current === hud) return;
			const touched = touchedAtRef.current + TOUCHED_MS - performance.now();
			hideTimersRef.current[hud] = setTimeout(
				() => {
					hideTimersRef.current[hud] = null;
					if (!splashActiveRef.current) hideHudNow(hud);
				},
				Math.max(delay, touched)
			);
		},
		[clearHideTimer, hideHudNow]
	);

	// Keep the volume HUD pinned while the mixer panel is open: it closes on
	// mouse leave via the edge-hover timeout instead, so a timer that is
	// already running is left alone.
	const resetVolumeHide = useCallback(() => {
		if (mixerExpandedRef.current) return;
		scheduleHide("volume", hoveredRef.current.volume ? PARKED_MS : 2000);
	}, [scheduleHide]);

	const resetBrightnessHide = useCallback(() => {
		scheduleHide("brightness", hoveredRef.current.brightness ? PARKED_MS : 2000);
	}, [scheduleHide]);

	/** The cursor is on that HUD's edge: it stays, unless the cursor stops moving. */
	const keepHovered = useCallback(
		(hud: Hud) => {
			clearHideTimer(hud);
			if (hud === "volume") resetVolumeHide();
			else resetBrightnessHide();
		},
		[clearHideTimer, resetVolumeHide, resetBrightnessHide]
	);
	useEffect(() => {
		const moved = () =>
			HUDS.filter((hud) => hoveredRef.current[hud] && hudsRef.current[hud]).forEach(keepHovered);
		window.addEventListener("mousemove", moved);
		return () => window.removeEventListener("mousemove", moved);
	}, [keepHovered]);

	useEffect(watchTouch, []);
	useEffect(() => {
		const touched = (e: PointerEvent) => {
			if (!isTouch(e)) return;
			touchedAtRef.current = performance.now();
			// One about to go starts to count again.
			for (const hud of HUDS)
				if (hudsRef.current[hud] && hideTimersRef.current[hud] !== null)
					scheduleHide(hud, TOUCHED_MS);
		};
		window.addEventListener("pointerdown", touched, true);
		window.addEventListener("pointerup", touched, true);
		return () => {
			window.removeEventListener("pointerdown", touched, true);
			window.removeEventListener("pointerup", touched, true);
		};
	}, [scheduleHide]);

	const holdHud = useCallback(
		(hud: Hud, held: boolean) => {
			const wasHeld = heldHudRef.current === hud;
			heldHudRef.current = held ? hud : null;
			if (held) clearHideTimer(hud);
			// The pointer left the open mixer while pressed: its edge hover already ended.
			else if (
				wasHeld &&
				hud === "volume" &&
				mixerExpandedRef.current &&
				!hoveredRef.current.volume
			)
				scheduleHide("volume", 700);
			else if (hud === "volume") resetVolumeHide();
			else resetBrightnessHide();
		},
		[clearHideTimer, scheduleHide, resetVolumeHide, resetBrightnessHide]
	);
	const holdVolume = useCallback((held: boolean) => holdHud("volume", held), [holdHud]);
	const holdBrightness = useCallback((held: boolean) => holdHud("brightness", held), [holdHud]);

	const beginOnboarding = useCallback(async () => {
		if (onboardingActiveRef.current) return;
		onboardingActiveRef.current = true;
		splashActiveRef.current = true;
		hideAllHuds();
		if (hideWindowTimeoutRef.current) clearTimeout(hideWindowTimeoutRef.current);
		setScreen("onboarding");
		try {
			await invoke("set_onboarding_active", { active: true });
		} catch (error) {
			console.error("Could not open onboarding", error);
			await invoke("set_onboarding_active", { active: false }).catch(console.error);
			onboardingActiveRef.current = false;
			splashActiveRef.current = false;
			setScreen("hud");
		}
	}, [hideAllHuds]);

	const tryHuds = useCallback(
		(trying: boolean) => {
			setTryingHuds(trying);
			applyHuds(trying ? BOTH_HUDS : NO_HUDS);
		},
		[applyHuds]
	);

	const finishOnboarding = useCallback(async () => {
		const isNew = !(await invoke<boolean>("get_onboarding_completed").catch(() => true));
		await invoke("complete_onboarding");
		if (isNew) {
			// The welcome told it already: Settings doesn't open on What's new.
			try {
				const key = "bloom-whats-new-seen";
				const value = await getVersion();
				await invoke("save_setting", { key, value });
				localStorage.setItem(key, value);
			} catch (error) {
				console.error("Could not mark What's new as seen", error);
			}
		}
		await invoke("set_onboarding_active", { active: false }).catch(console.error);
		tryHuds(false);
		onboardingActiveRef.current = false;
		splashActiveRef.current = false;
		setFirstWelcome(false);
		setScreen("hud");
	}, [tryHuds]);

	useEffect(() => {
		if (!isPrimaryOverlay) return;
		const unlisten = listen("open-onboarding", () => {
			void beginOnboarding();
		});
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, [beginOnboarding, isPrimaryOverlay]);

	// Load scale from settings
	useEffect(() => {
		const settings = getBootSettings();
		if (!settings) return;
		setLocale(resolveLanguage(settings["bloom-language"] as string | undefined));
		// A missing or unreadable value means 1.0 to the mouse hook too.
		setScale(parseBloomScale(settings["bloom-scale"]));
		if (settings["bloom-brightness-overlay-enabled"] !== undefined) {
			setBrightnessOverlayEnabled(settings["bloom-brightness-overlay-enabled"] === "true");
		}
		if (settings["bloom-volume-overlay-enabled"] !== undefined) {
			setVolumeOverlayEnabled(settings["bloom-volume-overlay-enabled"] === "true");
		}
		if (settings[VOLUME_POSITION_KEY] !== undefined) {
			setVolumeSide(asHudSide(settings[VOLUME_POSITION_KEY], DEFAULT_VOLUME_SIDE));
		}
		if (settings[BRIGHTNESS_POSITION_KEY] !== undefined) {
			setBrightnessSide(asHudSide(settings[BRIGHTNESS_POSITION_KEY], DEFAULT_BRIGHTNESS_SIDE));
		}
	}, []);

	// Seed the HUD with the live system volume; the system worker's only
	// startup event fires before this webview can register listeners.
	useEffect(() => {
		invoke<{ volume: number; is_muted: boolean }>("get_volume_state")
			.then((state) => {
				setVolume(state.volume);
				setIsMuted(state.is_muted);
			})
			.catch(() => {});
		invoke<number>("get_brightness")
			.then(setBrightness)
			.catch(() => {});
	}, []);

	// ── Splash Detection ──
	const splashInitializedRef = useRef(false);
	useEffect(() => {
		if (splashInitializedRef.current) return;
		splashInitializedRef.current = true;
		if (!isPrimaryOverlay) return;
		let disposed = false;
		const timers: ReturnType<typeof setTimeout>[] = [];
		const firstRun = localStorage.getItem("bloom-first-run") === null;
		const storedVersion = localStorage.getItem("bloom-app-version");
		void Promise.all([
			invoke<boolean>("get_onboarding_completed").catch((error) => {
				console.error("Could not read onboarding state", error);
				return true;
			}),
			getVersion().catch(() => storedVersion)
		]).then(([completed, currentVersion]) => {
			if (disposed || onboardingActiveRef.current) return;
			const splash = completed && (firstRun || storedVersion !== currentVersion);
			if (!splash && completed) {
				void emit("splash-done");
				return;
			}
			if (splash) {
				splashActiveRef.current = true;
				hideAllHuds();
				setScreen("splash");
				void invoke("set_splash_fullscreen", { fullscreen: true });
				timers.push(
					setTimeout(() => {
						splashActiveRef.current = false;
						setScreen("hud");
						void invoke("set_splash_fullscreen", { fullscreen: false }).catch(console.error);
						// What is new starts turned off: without this nobody would know it is there.
						if (
							currentVersion &&
							hasNews(localStorage.getItem("bloom-whats-new-seen"), currentVersion)
						)
							void invoke("open_settings_window").catch(console.error);
					}, SPLASH_MS)
				);
			} else {
				setFirstWelcome(true);
				void beginOnboarding();
			}
			timers.push(
				setTimeout(() => {
					// Not before: the Island reads them to know if it has to wait.
					localStorage.setItem("bloom-first-run", "done");
					if (currentVersion) localStorage.setItem("bloom-app-version", currentVersion);
					void emit("splash-done");
				}, ISLAND_MS)
			);
		});
		return () => {
			disposed = true;
			timers.forEach(clearTimeout);
		};
	}, [beginOnboarding, hideAllHuds, isPrimaryOverlay]);

	// ── In the Island (`island-unified`) ──
	// What changes with the keys is told to the Island of this display, which
	// draws it and answers. If it does not, the card comes out as always, and
	// so it does with the pointer on its edge: there it can be dragged.
	const popHud = useCallback(
		(hud: Hud) => {
			showHudNow(hud);
			if (hud === "volume") resetVolumeHide();
			else resetBrightnessHide();
		},
		[showHudNow, resetVolumeHide, resetBrightnessHide]
	);
	const [island] = useState(() => {
		const from = getCurrentWebviewWindow().label;
		return createIslandHandover(
			(what: IslandHud) => void emitTo(islandOf(from), ISLAND_HUD_EVENT, what).catch(() => {}),
			(hud) => {
				if (!splashActiveRef.current) popHud(hud);
			}
		);
	});
	const inIslandRef = useRef(false);
	inIslandRef.current = hudShape === "island-unified";
	const hudMeterRef = useRef(hudMeter);
	hudMeterRef.current = hudMeter;
	const announceHud = useCallback(
		(hud: Hud, percent: number, muted: boolean) => {
			const from = getCurrentWebviewWindow().label;
			// With its card out already, it goes on there.
			if (inIslandRef.current && !hudsRef.current[hud] && !tryingHudsRef.current) {
				if (island.offer({ hud, percent, muted, meter: hudMeterRef.current, from })) return;
			}
			popHud(hud);
		},
		[island, popHud]
	);
	useEffect(() => {
		const shown = listen<{ hud: Hud }>(ISLAND_HUD_SHOWN_EVENT, ({ payload }) =>
			island.shown(payload.hud)
		);
		return () => {
			island.stop();
			void shown.then((stop) => stop());
		};
	}, [island]);

	// ── Event Listeners ──
	useEffect(() => {
		const preventContext = (e: MouseEvent) => e.preventDefault();
		document.addEventListener("contextmenu", preventContext);

		const taken = () => splashActiveRef.current && !tryingHudsRef.current;
		// Every overlay tracks the current volume/brightness so its slider and
		// mixer stay accurate, but only the overlay the backend targets
		// (`overlay-volume` / `overlay-brightness`, the display under the
		// pointer) pops its HUD.
		const volStatePromise = listen("volume-change", (event: any) => {
			const { volume: newVolume, is_muted } = event.payload;
			setVolume(newVolume);
			setIsMuted(is_muted);
		});
		const brightStatePromise = listen("brightness-change", (event: any) => {
			const { brightness: newBrightness } = event.payload;
			setBrightness(newBrightness);
		});

		const volPromise = listen("overlay-volume", (event: any) => {
			if (taken() || !volumeOverlayEnabled) return;
			invoke("hide_native_osd");
			if (isEcho("volume")) return;
			const { volume: newVolume, is_muted } = event.payload;
			noteLevel(GENERAL, volumeRef.current * 100, newVolume * 100);
			setVolume(newVolume);
			setIsMuted(is_muted);
			announceHud("volume", newVolume * 100, is_muted);
		});

		const brightPromise = listen("overlay-brightness", (event: any) => {
			if (taken() || !brightnessOverlayEnabled) return;
			invoke("hide_native_osd");
			if (isEcho("brightness")) return;
			const { brightness: newBrightness } = event.payload;
			setBrightness(newBrightness);
			announceHud("brightness", newBrightness, false);
		});

		const autoUpdatePromise = listen<{ status: string; progress?: number }>(
			"auto-update-status",
			(event) => {
				if (!isPrimaryOverlay || onboardingActiveRef.current) return;
				const { status, progress } = event.payload;
				setUpdateStatus(status);
				if (progress !== undefined) setUpdateProgress(progress);

				if (status === "checking" || status === "downloading" || status === "installing") {
					splashActiveRef.current = true;
					hideAllHuds();
					setScreen("updating");
					invoke("set_splash_fullscreen", { fullscreen: true });
				} else if (status === "done") {
					splashActiveRef.current = false;
					setScreen("hud");
					invoke("set_splash_fullscreen", { fullscreen: false });
				}
			}
		);

		return () => {
			volStatePromise.then((fn) => fn());
			brightStatePromise.then((fn) => fn());
			volPromise.then((fn) => fn());
			brightPromise.then((fn) => fn());
			autoUpdatePromise.then((fn) => fn());
			document.removeEventListener("contextmenu", preventContext);
		};
	}, [volumeOverlayEnabled, brightnessOverlayEnabled, isPrimaryOverlay, announceHud, hideAllHuds]);

	// ── Edge Hover ──
	// Registered once and never again: registering is asynchronous, so
	// listeners torn down by a settings change could miss the very hover
	// events that change makes the mouse hook send. The hook is the authority
	// on edge hover: it only starts a hover for a HUD whose overlay and edge
	// hover are on and that claims its edge (both of them, stacked on a
	// shared edge), sends each start and end once, and sends ends before
	// starts. A start shows its HUD and holds it, unless volume goes first
	// (`hoverWanted`); an end only times out its own HUD. Neither touches the
	// other HUD's timer. The callbacks used here are stable (they read refs
	// only), so this registers once.
	useEffect(() => {
		// The mouse hook takes what a floating card reports as the mixer's, so for
		// it the pointer over the brightness is over the volume.
		let volumeIs: Hud = "volume";
		const onEdgeHover = (reported: Hud, hovered: boolean) => {
			if (reported === "volume" && hovered) {
				const { volume, brightness } = hudsRef.current;
				volumeIs = floatingRef.current && brightness && !volume ? "brightness" : "volume";
			}
			const hud = reported === "volume" ? volumeIs : reported;
			hoveredRef.current = { ...hoveredRef.current, [hud]: hovered };
			if (splashActiveRef.current) return;
			if (hovered) {
				if (!hoverWanted(hoveredRef.current, layoutRef.current)[hud]) return;
				showHudNow(hud);
				keepHovered(hud);
			} else {
				if (!hudsRef.current[hud]) return;
				scheduleHide(hud, hud === "volume" && mixerExpandedRef.current ? 700 : 1500);
			}
		};

		const volEdgePromise = listen<boolean>("volume-edge-hover", (event) =>
			onEdgeHover("volume", event.payload)
		);
		const brightEdgePromise = listen<boolean>("brightness-edge-hover", (event) =>
			onEdgeHover("brightness", event.payload)
		);

		return () => {
			volEdgePromise.then((fn) => fn());
			brightEdgePromise.then((fn) => fn());
		};
	}, [showHudNow, keepHovered, scheduleHide]);

	useSettingsSync({
		"bloom-volume-overlay-enabled": { set: setVolumeOverlayEnabled, defaultValue: true },
		"bloom-brightness-overlay-enabled": { set: setBrightnessOverlayEnabled, defaultValue: true },
		[VOLUME_POSITION_KEY]: {
			set: (value) => setVolumeSide(asHudSide(value, DEFAULT_VOLUME_SIDE)),
			defaultValue: DEFAULT_VOLUME_SIDE
		},
		[BRIGHTNESS_POSITION_KEY]: {
			set: (value) => setBrightnessSide(asHudSide(value, DEFAULT_BRIGHTNESS_SIDE)),
			defaultValue: DEFAULT_BRIGHTNESS_SIDE
		},
		[HUD_LAYOUT_KEY]: {
			set: (value) => setHudShape(parseHudLayout(value)),
			defaultValue: null
		},
		[HUD_METER_KEY]: {
			set: (value) => setHudMeter(parseHudMeter(value)),
			defaultValue: null
		},
		[HUD_EDGE_KEY]: {
			set: (value) => setCapsuleEdge(parseHudEdge(value)),
			defaultValue: null
		},
		"bloom-scale": {
			set: (value) => setScale(parseBloomScale(value)),
			defaultValue: null,
			raw: true
		},
		"bloom-language": {
			set: (value) => setLocale(resolveLanguage(String(value))),
			defaultValue: "system"
		}
	});

	// Side effects: turning an overlay off hides its HUD at once, and only
	// that HUD. Only the change to off acts, on what is on screen now
	// (`hudsRef`): checking the setting on every visibility change could hide
	// a HUD the mouse hook showed just before this window heard that its
	// overlay was turned on.
	const volumeOverlayWasEnabled = useRef(volumeOverlayEnabled);
	useEffect(() => {
		const turnedOff = volumeOverlayWasEnabled.current && !volumeOverlayEnabled;
		volumeOverlayWasEnabled.current = volumeOverlayEnabled;
		if (!turnedOff || splashActiveRef.current) return;
		if (hudsRef.current.volume) hideHudNow("volume");
	}, [volumeOverlayEnabled, hideHudNow]);

	const brightnessOverlayWasEnabled = useRef(brightnessOverlayEnabled);
	useEffect(() => {
		const turnedOff = brightnessOverlayWasEnabled.current && !brightnessOverlayEnabled;
		brightnessOverlayWasEnabled.current = brightnessOverlayEnabled;
		if (!turnedOff || splashActiveRef.current) return;
		if (hudsRef.current.brightness) hideHudNow("brightness");
	}, [brightnessOverlayEnabled, hideHudNow]);

	const wantedHuds = tryingHuds ? BOTH_HUDS : screen === "hud" ? huds : NO_HUDS;
	const anyHudWanted = wantedHuds.volume || wantedHuds.brightness;

	// ── HUD Layout ──
	// The slots come from the inputs the mouse hook hit-tests with: this
	// overlay's display height in physical px and the webview's pixel ratio
	// times `bloom-scale` (see `hudStackFits`). The hook reads the monitor
	// live; this window can only ask for it, so its reads are numbered
	// (`nextGeometry`) and a HUD comes on screen only once a read that is
	// current has landed (`hudDisplay`).
	const [geometrySync, dispatchGeometry] = useReducer(nextGeometry, NO_GEOMETRY);
	const geometryReadRef = useRef(0);
	const readMonitor = useCallback((showing: boolean) => {
		const request = ++geometryReadRef.current;
		const ratio = window.devicePixelRatio;
		dispatchGeometry({ type: "request", request, showing });
		invoke<{ monitor?: { height?: number } } | null>("get_window_monitor")
			.then((context) =>
				dispatchGeometry({
					type: "reply",
					request,
					height: context?.monitor?.height ?? null,
					ratio
				})
			)
			.catch((error) => {
				console.error("Could not read the window's monitor", error);
				dispatchGeometry({ type: "reply", request, height: null, ratio });
			});
	}, []);

	// Whether the overlay window is on screen, as this window last set it.
	const [overlayShown, setOverlayShown] = useState(false);
	const overlayShownRef = useRef(false);
	const markOverlayShown = useCallback((shown: boolean) => {
		overlayShownRef.current = shown;
		setOverlayShown(shown);
		if (!shown) dispatchGeometry({ type: "hidden" });
	}, []);

	// The layout, from the same geometry as the slots below.
	const geometry = geometrySync.geometry;
	const layout = hudLayout(
		volumeSide,
		brightnessSide,
		geometry?.height ?? 0,
		(geometry?.ratio ?? 0) * scale
	);
	layoutRef.current = layout;

	// Unless stacked, one HUD is on screen at a time: a layout change (sides,
	// monitor or scale) that finds both up keeps one (`layoutKeeps`). What is
	// drawn below is already fitted, so the other's card never appears for
	// the render before this lands. Then an edge hover the old layout held
	// back (both hovered, one at a time) shows once the new one allows it.
	useEffect(() => {
		const keep = layoutKeeps(lastShownHudRef.current, hoveredRef.current);
		applyHuds(fitHudsToLayout(hudsRef.current, keep, layout));
		if (splashActiveRef.current) return;
		const wanted = hoverWanted(hoveredRef.current, layout);
		for (const hud of HUDS) {
			if (!wanted[hud] || hudsRef.current[hud]) continue;
			showHudNow(hud);
			keepHovered(hud);
		}
	}, [layout, applyHuds, showHudNow, keepHovered]);

	// Which cards are drawn: what the last render drew carries a card on
	// screen through a refresh (see `hudDisplay`). Recomputed from itself, so
	// a repeated render draws the same.
	const drawnRef = useRef<HudVisibility>(NO_HUDS);
	const display = hudDisplay(
		geometrySync,
		tryingHuds && layout === "opposite"
			? BOTH_HUDS
			: fitHudsToLayout(
					wantedHuds,
					layoutKeeps(lastShownHudRef.current, hoveredRef.current),
					layout
				),
		drawnRef.current,
		overlayShown
	);
	drawnRef.current = display.draw;

	// A display-scale change, or the overlay being resized onto another
	// monitor, changes the geometry. (No read at startup: a read only brings
	// a hidden overlay on screen if it is made as it starts showing.)
	useEffect(() => {
		const changed = () => readMonitor(false);
		window.addEventListener("resize", changed);
		const stopRatio = onPixelRatioChange(changed);
		return () => {
			window.removeEventListener("resize", changed);
			stopRatio();
		};
	}, [readMonitor]);

	// Moving this overlay to another display (or its DPI change) changes the
	// geometry the HUD layout is based on.
	const monitorId = monitorContext?.monitor.id ?? null;
	useEffect(() => {
		if (monitorId) readMonitor(false);
	}, [monitorId, readMonitor]);

	// Nothing tells a hidden overlay that the primary monitor changed, so
	// each showing reads it afresh, after moving the window onto it so the
	// read sees its pixel ratio there too.
	useEffect(() => {
		if (!anyHudWanted || overlayShownRef.current) return;
		let current = true;
		invoke("sync_overlay_position")
			.catch(() => {})
			.finally(() => {
				if (current) readMonitor(true);
			});
		return () => {
			current = false;
		};
	}, [anyHudWanted, readMonitor]);

	// A failed read is retried, backing off, only while a HUD waits for it.
	const retryGeometry =
		anyHudWanted && !geometrySync.fresh && !geometrySync.inFlight && geometrySync.failures > 0;
	useEffect(() => {
		if (!retryGeometry) return;
		const timer = setTimeout(() => readMonitor(false), geometryRetryDelay(geometrySync.failures));
		return () => clearTimeout(timer);
	}, [retryGeometry, geometrySync.failures, readMonitor]);

	const slotOffsets = useMemo(
		() =>
			hudSlotOffsets(
				volumeSide,
				brightnessSide,
				geometry?.height ?? 0,
				(geometry?.ratio ?? 0) * scale
			),
		[volumeSide, brightnessSide, geometry, scale]
	);

	// ── Live Peek ──
	useEffect(() => {
		const unlisten = listen<{ hwnd: number | null }>("bloom-live-peek", ({ payload }) =>
			setPeek(payload.hwnd)
		);
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, []);

	// The window takes the whole display the way the splash does, which only the
	// primary overlay can. Windows draws the picture over it.
	useEffect(() => {
		if (!peeking || document.documentElement.dataset.batterySaver) return;
		let disposed = false;
		let thumbId: number | null = null;
		let timer = 0;
		const unregister = (id: number) =>
			void invoke("unregister_live_thumbnail", { thumbId: id }).catch(() => {});
		const register = () => {
			const width = window.innerWidth;
			const height = window.innerHeight;
			const side = Math.round(width * 0.06);
			const top = Math.round(height * 0.06);
			// Clear of the Dock and its preview at the bottom.
			const below = Math.min(Math.round(height * 0.35), 320);
			invoke<number>("register_live_thumbnail", {
				targetLabel: getCurrentWebviewWindow().label,
				sourceHwnd: peek,
				x: side,
				y: top,
				width: width - 2 * side,
				height: height - top - below
			})
				.then((id) => {
					if (disposed) unregister(id);
					else thumbId = id;
				})
				.catch(() => {});
		};
		invoke("set_splash_fullscreen", { fullscreen: true })
			.then(() => {
				if (disposed) return;
				markOverlayShown(true);
				sendRegionRef.current();
				// The new size reaches the page a moment later.
				timer = window.setTimeout(register, 80);
			})
			.catch(() => {});
		return () => {
			disposed = true;
			clearTimeout(timer);
			if (thumbId !== null) unregister(thumbId);
			// A splash or an update took the screen for itself meanwhile.
			if (splashActiveRef.current || screenRef.current === "updating") return;
			invoke("set_splash_fullscreen", { fullscreen: false })
				.then(() => markOverlayShown(false))
				.catch(() => {});
		};
	}, [peeking, peek, markOverlayShown]);

	// ── Window Visibility Management ──
	useEffect(() => {
		const syncWindow = async () => {
			try {
				const appWindow = getCurrentWebviewWindow();
				if (hideWindowTimeoutRef.current) {
					clearTimeout(hideWindowTimeoutRef.current);
					hideWindowTimeoutRef.current = null;
				}

				// The peek has it on screen.
				if (peeking) return;
				if (spread) {
					markOverlayShown(true);
					await appWindow.show();
					return;
				}

				if (screen === "hud" && !anyHudWanted) {
					// Wait for exit animation to finish before hiding
					hideWindowTimeoutRef.current = setTimeout(async () => {
						// Marked first, so a HUD that shows while the hide is
						// under way reads the monitor afresh.
						markOverlayShown(false);
						await appWindow.hide();
					}, 400);
				} else if (screen !== "hud" || display.show) {
					// Position the window first, then show
					await invoke("sync_overlay_position");
					markOverlayShown(true);
					await appWindow.show();
				}
				// Otherwise a HUD waits for a current monitor read (see
				// `hudDisplay`): a hidden window stays hidden, and one on
				// screen stays as it is.
			} catch (e) {
				console.error("Window management error:", e);
			}
		};

		// Don't manage window visibility during splash — Rust handles it
		if (screen !== "splash" && !splashActiveRef.current) {
			syncWindow();
		}

		return () => {
			if (hideWindowTimeoutRef.current) clearTimeout(hideWindowTimeoutRef.current);
		};
		// `huds`: re-sync whenever a HUD shows or hides, as each mode change did.
	}, [screen, huds, display.show, markOverlayShown, peeking, spread]);

	// ── Volume Controls ──
	const sendVolume = useTrailingThrottle((newVol: number) => {
		invoke("set_volume", { volume: newVol }).catch(() => {});
	}, 50);
	const handleVolumeChange = useCallback(
		(newVol: number) => {
			changedHereRef.current.volume = performance.now();
			setVolume(newVol);
			setIsMuted(newVol === 0);
			showHudNow("volume");
			resetVolumeHide();
			sendVolume(newVol);
		},
		[showHudNow, resetVolumeHide, sendVolume]
	);

	const handleMuteToggle = useCallback(() => {
		// At 0 there is nothing to unmute: the level it had comes back.
		if (volume === 0) return handleVolumeChange(beforeOf(GENERAL).percent / 100);
		changedHereRef.current.volume = performance.now();
		setIsMuted(!isMuted);
		showHudNow("volume");
		resetVolumeHide();
		invoke("set_volume_muted", { muted: !isMuted }).catch(() => {});
	}, [isMuted, volume, handleVolumeChange, showHudNow, resetVolumeHide]);

	const handleMixerExpandedChange = useCallback(
		(expanded: boolean) => {
			mixerExpandedRef.current = expanded;
			setMixerExpanded(expanded);
			if (expanded) {
				// Cancel a volume hide scheduled before the mixer opened (e.g.
				// the edge-hover timeout) so opening it can't close it mid-click.
				// The brightness HUD keeps its own timer.
				clearHideTimer("volume");
			} else {
				resetVolumeHide();
			}
		},
		[clearHideTimer, resetVolumeHide]
	);

	// The mixer from the Island: the card comes out with it open. It waits for the
	// pointer, which is still on the Island, as long as for one that stopped.
	useEffect(() => {
		const opened = listen(ISLAND_HUD_MIXER_EVENT, () => {
			if (splashActiveRef.current) return;
			showHudNow("volume");
			handleMixerExpandedChange(true);
			scheduleHide("volume", PARKED_MS);
		});
		return () => void opened.then((stop) => stop());
	}, [showHudNow, handleMixerExpandedChange, scheduleHide]);

	// Collapse the mixer only after the notch's exit animation finishes (see
	// onGone on the volume HUD's Presence) so an open panel
	// retracts as one surface. Splash/update unmount the HUDs without an exit,
	// so reset there instead; otherwise the mixer would reopen expanded.
	useEffect(() => {
		if (screen !== "hud" && screen !== "onboarding" && mixerExpanded) {
			collapseMixer();
		}
	}, [screen, mixerExpanded, collapseMixer]);

	// ── Brightness Controls ──
	const sendBrightness = useTrailingThrottle((newBrightness: number) => {
		invoke("set_brightness", { brightness: Math.round(newBrightness) }).catch(() => {});
	}, 50);
	const handleBrightnessChange = useCallback(
		(newBrightness: number) => {
			changedHereRef.current.brightness = performance.now();
			setBrightness(newBrightness);
			showHudNow("brightness");
			resetBrightnessHide();
			sendBrightness(newBrightness);
		},
		[showHudNow, resetBrightnessHide, sendBrightness]
	);

	// The cards are `position: fixed`, so this only keeps the container as it
	// was: aligned to the side of the HUD on screen, volume first.
	const isLeft = huds.volume
		? volumeSide === "left"
		: huds.brightness
			? brightnessSide === "left"
			: false;

	const sendOverlayRegion = useMemo(
		() =>
			createRegionSender((rects) => {
				invoke("set_window_region", { rects, scale: window.devicePixelRatio }).catch(() => {});
			}),
		[]
	);

	// Clip the full-screen overlay to what it draws (see window_region.rs).
	// The splashes cover the screen. Otherwise each HUD has a home zone, its
	// full card in its slot (see `hudHomeZones`), so a card scaling in from
	// the edge is never clipped; with the mixer open the volume HUD's zone
	// spans the widest mixer, at the volume card's height only. The HUDs and
	// the mixer panel are measured on top, padded for their shadows. Which
	// parts take the mouse is the mouse hook's call (`hud::over_any_card`):
	// the gap between stacked cards stays click-through, though its flares
	// are drawn.
	const drawsVolume = display.draw.volume;
	const drawsBrightness = display.draw.brightness;
	const sendCurrentRegion = () => {
		const width = window.innerWidth;
		const height = window.innerHeight;
		if (peeking || spread || screen === "splash" || screen === "updating") {
			sendOverlayRegion([{ x: 0, y: 0, width, height }]);
			return;
		}
		if (screen === "onboarding" && !tryingHuds) {
			// Nothing else: the window takes every click inside its region.
			sendOverlayRegion(onboardingRegion);
			return;
		}
		const volumeWidth = mixerExpanded ? HUD_CARD_WIDTH + MIXER_MAX_WIDTH : HUD_CARD_WIDTH;
		sendOverlayRegion([
			...(screen === "onboarding" ? onboardingRegion : []),
			// A card that floats leaves the slots at the sides to what is behind.
			...(floating
				? []
				: hudHomeZones(width, height, scale, volumeSide, brightnessSide, slotOffsets, volumeWidth)),
			...measureElements([[".hud-card", 24]])
		]);
		reportFloating();
	};
	// The mouse hook only knows the slots at the sides, and the one rectangle that
	// the mixer reports: a card that floats says there where it takes the mouse.
	const floatingRect = useRef("");
	const reportFloating = () => {
		const cards = floating ? measureElements([[".hud-card:not([data-leaving])", 0]]) : [];
		if (!cards.length) {
			if (floatingRect.current) invoke("clear_volume_mixer_rect").catch(() => {});
			floatingRect.current = "";
			return;
		}
		const x = Math.min(...cards.map((card) => card.x));
		const y = Math.min(...cards.map((card) => card.y));
		const width = Math.max(...cards.map((card) => card.x + card.width)) - x;
		const height = Math.max(...cards.map((card) => card.y + card.height)) - y;
		const rect = { x, y, width, height, scale: window.devicePixelRatio };
		const key = Object.values(rect).join();
		if (key === floatingRect.current) return;
		floatingRect.current = key;
		invoke("set_volume_mixer_rect", rect).catch(() => {});
	};
	const sendRegionRef = useRef(sendCurrentRegion);
	sendRegionRef.current = sendCurrentRegion;
	// Only when something it is made of changes, never for a new level. The
	// programs of the mixer change the size of their card.
	useEffect(() => {
		const send = () => sendRegionRef.current();
		send();
		const observer = new ResizeObserver(send);
		document.querySelectorAll(".hud-card").forEach((card) => observer.observe(card));
		window.addEventListener("resize", send);
		return () => {
			observer.disconnect();
			window.removeEventListener("resize", send);
		};
	}, [
		screen,
		tryingHuds,
		onboardingRegion,
		mixerExpanded,
		scale,
		volumeSide,
		brightnessSide,
		slotOffsets,
		drawsVolume,
		drawsBrightness,
		cardLayout,
		capsuleEdge,
		peeking,
		spread
	]);
	useEffect(() => sendOverlayRegion.dispose, [sendOverlayRegion]);
	const drawing: HudDrawing = { layout: cardLayout, meter: hudMeter, capsuleEdge, scale };

	return (
		<div className="overlay-container">
			{screen === "onboarding" && (
				<Suspense>
					<Onboarding
						scale={scale}
						intro={firstWelcome}
						onClose={finishOnboarding}
						onRegion={setOnboardingRegion}
						onTryHuds={tryHuds}
					/>
				</Suspense>
			)}
			{screen === "splash" && <Splash scale={scale} />}

			<AltTabOverlay onOpen={setSwitching} />
			{flights.map((flight) => (
				<FlyingWindow
					key={flight.id}
					flight={flight}
					onDone={() => setFlights((all) => all.filter(({ id }) => id !== flight.id))}
				/>
			))}

			{/* Auto-Update Splash */}
			<Presence show={screen === "updating"} ms={300}>
				{(leave) => (
					<div className="update-splash" {...leave}>
						<img src="/bloom.png" className="update-splash-logo" alt="Bloom Plus" />
						<p className="update-splash-text">
							{updateStatus === "checking" && t("overlay.update.checking")}
							{updateStatus === "downloading" &&
								t("overlay.update.downloading", { percent: updateProgress })}
							{updateStatus === "installing" && t("overlay.update.installing")}
						</p>
						{updateStatus === "downloading" && (
							<div className="update-progress-bar">
								<div className="update-progress-fill" style={{ width: `${updateProgress}%` }} />
							</div>
						)}
					</div>
				)}
			</Presence>

			{/* Volume / Brightness Overlay */}
			{(screen === "hud" || screen === "onboarding") && (
				<div
					// A card that floats is measured again where it ends.
					onTransitionEnd={(e) => {
						if (floating && (e.target as Element).classList.contains("hud-card"))
							sendRegionRef.current();
					}}
					style={{
						zoom: scale,
						height: "100%",
						display: "flex",
						alignItems: "center",
						justifyContent: isLeft ? "flex-start" : "flex-end",
						width: "100%"
					}}
				>
					{/* One presence per HUD, so each enters and exits on its own. */}
					<Presence
						show={display.draw.volume}
						ms={170}
						onGone={() => {
							if (mixerExpandedRef.current) collapseMixer();
						}}
					>
						{(leave) => (
							<VolumeMixerHud
								volume={volume}
								isMuted={isMuted}
								onVolumeChange={handleVolumeChange}
								onMuteToggle={handleMuteToggle}
								mixerExpanded={mixerExpanded}
								onMixerExpandedChange={handleMixerExpandedChange}
								onHold={holdVolume}
								side={volumeSide}
								offset={slotOffsets.volume}
								drawing={drawing}
								leave={leave}
							/>
						)}
					</Presence>
					<Presence show={display.draw.brightness} ms={170}>
						{(leave) => (
							<BrightnessHud
								{...drawing}
								percent={brightness}
								onPercent={handleBrightnessChange}
								onHold={holdBrightness}
								side={brightnessSide}
								offset={slotOffsets.brightness}
								leave={leave}
							/>
						)}
					</Presence>
				</div>
			)}
		</div>
	);
}

// The first card would otherwise show another font until this one is read.
void document.fonts.load('600 11px "Inter Variable"');

/** After a failure, lets go of the screen and starts over. */
function LetGo() {
	useEffect(() => {
		void invoke("set_onboarding_active", { active: false }).catch(console.error);
		void invoke("set_splash_fullscreen", { fullscreen: false }).catch(console.error);
	}, []);
	return <StartOver />;
}

void fillMirror().then(async () => {
	await initI18n();
	createRoot(document.getElementById("root")!).render(
		<StrictMode>
			<ErrorBoundary name="overlay" fallback={<LetGo />}>
				<OverlayApp />
			</ErrorBoundary>
		</StrictMode>
	);
});
