import { flow, t, tCount, useTranslation, resolveLanguage, setLocale } from "./i18n";
import {
	Fragment,
	lazy,
	Suspense,
	useState,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useCallback,
	memo
} from "react";
import { m, AnimatePresence } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import {
	Activity,
	AppWindow,
	ArrowUpToLine,
	BatteryCharging,
	Blend,
	BrushCleaning,
	Check,
	ChevronUp,
	Cpu,
	Eye,
	EyeOff,
	File,
	Flower,
	Flower2,
	FolderOpen,
	HardDrive,
	ImagePlus,
	Layers,
	LayoutGrid,
	LayoutPanelLeft,
	Lock,
	LogOut,
	Monitor,
	MonitorCog,
	Moon,
	Network,
	OctagonX,
	Package,
	PanelBottom,
	Pin,
	PinOff,
	Plus,
	Power,
	RotateCw,
	Search,
	SeparatorVertical,
	Settings,
	ShieldCheck,
	SquareMenu,
	Trash2,
	Undo2,
	Volume2,
	VolumeX,
	X,
	Zap,
	type LucideIcon
} from "lucide-react";
import { emitTo } from "@tauri-apps/api/event";
import { listen } from "./tauriEvent";
import { errorCode, errorMessage } from "./errorMessages";
import { wheelSteps } from "./hudSide";
import { dockStep } from "./dockKeyboard";
import { jumpRows, type JumpListData } from "./dockJumpList";
import { WHEEL_VOLUME_STEP, sessionsOf } from "./dockWheel";
import { useBatterySaver } from "./hooks/useBatterySaver";
import { useTrailingThrottle } from "./hooks/useTrailingThrottle";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import "./Dock.css";
import "./styles/morph.css";
import { createLongPress, isTouch, watchTouch } from "./touch";
import { DockMenu, type DockMenuItem } from "./components/DockMenu";
import {
	DockAppItem,
	DockItemName,
	hear,
	isMinimized,
	liftsOff,
	noteTitles,
	parseDockScale,
	parseLaunchAnim,
	parseSeparators,
	restorePin,
	soundOf,
	transferOwner,
	windowButtons,
	type AppSound,
	type AudioMeter,
	type DockButton,
	type DockItemActions,
	type TitleProgress,
	type WindowedApp
} from "./components/DockAppItem";
import { DockClockCorner } from "./components/DockClockCorner";
import type { PreviewWindow, SnapPreset } from "./components/DockPreview";
import { EdgeSurface } from "./components/EdgeSurface";
import { FolderStack } from "./components/FolderStack";
import { VirtualDesktopPills } from "./components/VirtualDesktopPills";
import { WorkspacePicker } from "./components/WorkspacePicker";
import { initTheme } from "./theme";
import { GLIDE, createSwipe, reducedMotion, useFlip, useSprings } from "./hooks/useFlip";
import { useFlag } from "./hooks/useFlag";
import { useSettingBool } from "./hooks/useSettingStore";
import { getBootSettings } from "./hooks/settingsBus";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { useWindowMonitorContext } from "./hooks/useWindowMonitorContext";
import { useOnboardingReveal } from "./hooks/useOnboardingReveal";
import {
	CAPSULE_EXTRA,
	barBox,
	capsuleRegion,
	capsuleStretch,
	dockMargin,
	dockOverlapSpan,
	flightToIcon,
	growBar,
	labelsFit,
	layoutRect,
	parseDockRadius,
	parseDockShape,
	parseDockSide,
	popupPlace,
	reachEdge,
	rowFit,
	shapeAt,
	unionRect,
	type LensedIcon,
	type PopupAnchor
} from "./dockGeometry";
import { hoverDockItem, quietDockNames, useHoverEffect } from "./dockHoverStore";
import { pressIcon, replaceDragged, type DragInfo } from "./iconDrag";
import {
	parseActiveStyle,
	parseIconStyle,
	parseIconTone,
	type BloomIconTone,
	type DockActiveStyle,
	type DockIconStyle
} from "./dockIconStyle";
import { badgeForApp, parseBadges } from "./dockBadges";
import { LENS_DEFAULTS, createDockLens, lensOverflow, parseLens } from "./dockLens";
import {
	FLOWERS_KEY,
	parseFlowers,
	programKey,
	withFlower,
	type FlowerChoice
} from "./bloomIcons/flowers";
import { flowerCatalog, loadCatalog } from "./bloomIcons/catalog";
import { BloomBadge } from "./components/BloomBadge";
import {
	addGroupRaw,
	addPins,
	openGroupApps,
	parseGroups,
	pinDrag,
	removeGroupRaw,
	updateGroupRaw,
	type DockGroup
} from "./dockGroups";
import {
	DOCK_MONITOR_MODES_KEY,
	DOCK_PER_MONITOR_APPS_KEY,
	parseMonitorModes,
	resolveBehaviorMode,
	type MonitorModeOverrides
} from "./monitors";

import {
	canMatchByProgram,
	isOtherProgram,
	isSameWebApp,
	isWebAppId,
	dockIconKey,
	matchesPackagedExecutable,
	mergeTrayApps,
	parseHiddenBackgroundPaths,
	pinnableApp,
	refreshDockPins,
	selectDockTrayApps,
	selectHiddenTrayApps,
	trayIconLabel,
	trayInteractionIds,
	type AppInfo,
	type TrayApp
} from "./dockApps";
import {
	dockExtraDisplayName,
	driveLetter,
	hideDrive,
	removeCustomFolder,
	type DockExtra
} from "./dockExtras";
import {
	DRAG_RAISE_DELAY_MS,
	droppedFiles,
	insertionIndex,
	isPinningDrag,
	type DockDragEvent,
	type DraggedItem
} from "./dockDrop";
import { plain } from "./search/math";
import { applyTransfer, type Transfer, type TransferUpdate } from "./transfers";
import { createRegionSender, measureElements, type RegionRect } from "./windowRegion";

// It brings the whole catalog of flowers.
const FlowerPicker = lazy(() =>
	import("./components/FlowerPicker").then((module) => ({ default: module.FlowerPicker }))
);

// Host processes (Edge/Chrome/Brave/ApplicationFrameHost) run every PWA/UWP
// window, so their window title must be part of their identity — otherwise two
// PWAs running under the same browser collapse into a single dock item.
const HOST_PROCESSES = ["msedge.exe", "chrome.exe", "brave.exe", "applicationframehost.exe"];
export function isBrowserHost(path: string) {
	const p = path.toLowerCase();
	return HOST_PROCESSES.some((host) => p.includes(host));
}

// Stable identity for a dock item.
export function appIdentity(p: string, executable?: string, name?: string) {
	if (!p) return "";
	const normalized = p.toLowerCase().replace(/\\/g, "/");
	// Shell application ids (AUMIDs) and bare names are unique on their own.
	if (!normalized.includes("/")) return normalized;
	if (name && isBrowserHost(normalized)) {
		return `${normalized}:${name.toLowerCase()}`;
	}
	if (executable) return `${normalized}:${executable.toLowerCase()}`;
	return normalized;
}

const itemKey = (app: AppInfo) => appIdentity(app.path, app.executable, app.name);

const windowsOf = (app: AppInfo) =>
	app.all_hwnds?.map(([hwnd]) => hwnd) ?? (app.hwnd ? [app.hwnd] : []);

/** A drag this short was a click with a shaky hand: they start at 3 px. */
const isTremble = ({ offset }: DragInfo) => Math.hypot(offset.x, offset.y) < 10;

/** Bloom keeps its own icon in every style. */
const isBloomItself = ({ name, path }: { name: string; path: string }) =>
	name.toLowerCase() === "bloom" ||
	path.toLowerCase() === "com.sehaz.bloom" ||
	path.toLowerCase().includes("bloom.exe");

function sameWindows(left: AppInfo["all_hwnds"] = [], right: AppInfo["all_hwnds"] = []): boolean {
	return (
		left.length === right.length &&
		left.every(([hwnd, title], index) => hwnd === right[index][0] && title === right[index][1])
	);
}

// WinEvent notifications can arrive for windows that do not change the dock.
// Keep the existing array when its visible content is identical so Framer
// Motion does not restart dock layout work on every notification.
function sameRunningApps(left: WindowedApp[], right: WindowedApp[]): boolean {
	return (
		left.length === right.length &&
		left.every((app, index) => {
			const next = right[index];
			return (
				app.name === next.name &&
				app.path === next.path &&
				app.icon === next.icon &&
				app.is_running === next.is_running &&
				app.is_background === next.is_background &&
				app.hwnd === next.hwnd &&
				app.executable === next.executable &&
				(app.tray_ids?.join("\0") ?? "") === (next.tray_ids?.join("\0") ?? "") &&
				(app.minimized_hwnds?.join() ?? "") === (next.minimized_hwnds?.join() ?? "") &&
				sameWindows(app.all_hwnds, next.all_hwnds)
			);
		})
	);
}

// Fuzzy identity: a running window and its installed/pinned entry often carry
// different paths (exe vs .lnk vs AUMID), so exact keys miss and the same app
// looks pinnable twice. Mirrors the dock list's own pinned↔running matching.
export function isSameApp(a: AppInfo, b: AppInfo): boolean {
	if (!a.path || !b.path) return false;
	if (itemKey(a) === itemKey(b)) return true;
	if (matchesPackagedExecutable(a, b)) return true;
	// A web app pinned by its id and its running window (its browser's process).
	if (isSameWebApp(a, b)) return true;
	// Browser hosts run many apps under one exe — only the full identity
	// (which folds in the window/AUMID name) can match those.
	if (isBrowserHost(a.path) || isBrowserHost(b.path)) return false;
	const aId = isIdentifier(a.path);
	const bId = isIdentifier(b.path);
	// Two opaque shell ids match only exactly (checked above).
	if (aId && bId) return false;
	if (aId !== bId) {
		// One side is a shell id (AUMID), the other a file path. AUMIDs embed
		// the product name (ZedIndustries.Zed, com.squirrel.Figma.Figma), so
		// match on overlapping display names plus id/stem cross-containment.
		// This is the common shape: installed entries come from the AppsFolder
		// scan (AUMID) while pinned entries are exe/.lnk paths.
		const fileSide = aId ? b : a;
		const idLower = (aId ? a : b).path.toLowerCase();
		const na = a.name.toLowerCase();
		const nb = b.name.toLowerCase();
		if (na !== nb && !na.includes(nb) && !nb.includes(na)) return false;
		const stem = (fileSide.executable?.toLowerCase() || fileOf(fileSide.path)).replace(
			/\.(exe|lnk)$/,
			""
		);
		return stem.length >= 3 && idLower.includes(stem);
	}
	if (appIdentity(a.path) === appIdentity(b.path)) return true;
	const normExe = (s: string) => (s.endsWith(".exe") ? s : `${s}.exe`);
	const aExe = a.executable?.toLowerCase() || fileOf(a.path);
	const bExe = b.executable?.toLowerCase() || fileOf(b.path);
	if (!aExe || !bExe) return false;
	return normExe(aExe) === normExe(bExe) && !isOtherProgram(a, b);
}

const fileOf = (p: string) =>
	(p.split("/").pop()?.split("\\").pop()?.toLowerCase() || "").replace(/\.lnk$/, "");

// Shell application ids (AUMIDs) identify one specific app; two different PWAs
// running in the same browser must never be matched by their shared exe name.
const isIdentifier = (p: string) => !p.includes("/") && !p.includes("\\");

// Resolve the configured start-button icon to a public asset, or to the data
// URI of a user-uploaded icon (stored with a "custom:" prefix).
// Task View's glyph: a window in front of another, as on the taskbar.
function TaskViewIcon() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			strokeWidth="1.8"
			strokeLinecap="round"
			role="img"
			aria-label={t("ui.dock.taskView")}
		>
			<rect x="3.5" y="7.5" width="13" height="13" rx="3" />
			<path d="M8 3.5h9.5a3 3 0 0 1 3 3V16" />
		</svg>
	);
}

/** Lucide has no eject symbol. */
function Eject({ size, strokeWidth }: { size?: number; strokeWidth?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={strokeWidth}
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d="M12 4.5 4.5 14h15zM4.5 19h15" />
		</svg>
	);
}

/** What a context menu is about. */
type MenuTarget =
	| { kind: "app"; app: AppInfo }
	| { kind: "extra"; extra: DockExtra }
	| { kind: "group"; group: DockGroup }
	| { kind: "task-view" }
	| { kind: "dock" };

/** What floats over the bar, one at a time: a menu, a folder's files, a group's
 * apps or the flowers to choose from. */
type Over = {
	/** The icon it opened from, which stays raised meanwhile. */
	key: string;
} & PopupAnchor &
	// `hung` is a window of its program that stopped answering.
	(
		| { kind: "menu"; target: MenuTarget; hung?: number; jumps?: JumpListData }
		| { kind: "folder"; extra: DockExtra }
		| { kind: "group"; id: string }
		| { kind: "flower"; app: AppInfo }
		| { kind: "workspaces" }
	);

/** The overlay of this display. */
const overlayLabel = () => getCurrentWebviewWindow().label.replace(/^dock/, "overlay");

/** The one before, if the new one says the same: nothing is drawn again. */
function keepSame(before: Record<string, number>, next: Record<string, number>) {
	const keys = Object.keys(next);
	const same =
		keys.length === Object.keys(before).length && keys.every((key) => before[key] === next[key]);
	return same ? before : next;
}

function resolveStartIcon(startIcon: string): string {
	if (startIcon === "bloom-colorful") return "/bloom-colorful.png";
	if (startIcon === "bloom-golden") return "/bloom-golden.png";
	if (startIcon === "bloom-biscuit") return "/bloom-biscuit.png";
	if (startIcon === "windows") return "/windows-11.png";
	if (startIcon.startsWith("custom:")) return startIcon.slice("custom:".length);
	return "/bloom.png";
}

/** A setting kept as text. This window has them all by its first draw (dock-main.tsx). */
function useText(key: string, fallback: string) {
	const [value, setValue] = useState(() => localStorage.getItem(key) ?? fallback);
	useSettingsSync({
		[key]: { set: (next: unknown) => setValue(String(next)), defaultValue: fallback, raw: true }
	});
	return [value, setValue] as const;
}

/** How long the lens waits for the pointer between two capsules. */
const CROSS_MS = 120;
/** How long the Dock stays when a finger calls it from the edge. */
const TOUCH_REVEAL_MS = 3000;
/** And the windows of an icon, after a finger stayed on it. */
const HELD_MS = 6000;

/** The glass of each capsule goes with the icons the lens moves in it, and so does what is
 * not an icon. `probe` is what the lens stretches: how far the row opens where it ends. */
function stretchCapsules(bar: HTMLElement, probe: HTMLElement, upright: boolean) {
	const axis = upright ? 1 : 0;
	const along = (text: string, missing: number) => {
		const value = parseFloat(text.split(" ")[axis] ?? "");
		return Number.isNaN(value) ? missing : value;
	};
	const lengthOf = (element: HTMLElement) =>
		upright ? element.offsetHeight : element.offsetWidth;
	const place = (moved: number) => (!moved ? "" : upright ? `0 ${moved}px` : `${moved}px`);
	/** From right to left, the row ends at the left. */
	const way = upright ? 1 : flow();
	const end =
		along(probe.style.translate, 0) +
		(way * (along(probe.style.scale, 1) - 1) * lengthOf(probe)) / 2;
	const lensed = (piece: HTMLElement): LensedIcon => {
		if (!piece.classList.contains("dock-icon")) return { moved: end, size: 0, scale: 1 };
		const size = lengthOf(piece.parentElement!);
		// It is moved in its own pixels, and the row may be smaller (see dockLens.ts).
		const moved = along(piece.style.translate, 0) * (size / 36);
		return { moved, size, scale: parseFloat(piece.style.scale) || 1 };
	};
	for (const piece of bar.querySelectorAll<HTMLElement>("[data-dock-room]"))
		piece.style.translate = place(end);
	for (const segment of bar.querySelectorAll<HTMLElement>(".dock-segment")) {
		const glass = segment.querySelector<HTMLElement>(":scope > .edge-surface")!;
		const pieces = segment.querySelectorAll<HTMLElement>(".dock-icon, [data-dock-room]");
		if (!pieces.length) continue;
		const ends = [lensed(pieces[0]), lensed(pieces[pieces.length - 1])];
		const [first, last] = way === 1 ? ends : ends.reverse();
		const { moved, scale } = capsuleStretch(first, last, lengthOf(segment));
		glass.style.translate = place(moved);
		glass.style.scale = scale === 1 ? "" : upright ? `1 ${scale}` : `${scale} 1`;
	}
}

/** Add App and the hidden tray icons come and go like the menus. */
const POPUP_MOTION = {
	initial: { opacity: 0, scale: 0.94, y: 4 },
	animate: { opacity: 1, scale: 1, y: 0 },
	exit: { opacity: 0, transition: { duration: 0.11 } },
	transition: { duration: 0.14, ease: [0.16, 1, 0.3, 1] as const }
};

const Dock = memo(function Dock() {
	const { locale } = useTranslation();
	const monitorContext = useWindowMonitorContext();
	const monitorId = monitorContext?.monitor.id ?? null;
	// The first dock lists what belongs to no other: programs in the tray, and
	// windows on a display without a dock (see get_active_windows).
	const isFirstDock = getCurrentWebviewWindow().label === "dock";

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

	const [pinnedApps, setPinnedApps] = useState<AppInfo[]>([]);
	const pinsRef = useRef<AppInfo[] | null>(null);
	const pinWriteRef = useRef(Promise.resolve());
	const reorderingPins = useRef(false);
	const orderBefore = useRef("");
	/** The icon being dragged went somewhere: bringing it back is not a click. */
	const strayed = useRef(false);
	const refreshAfterReorder = useRef<(() => void) | null>(null);

	const updatePins = (apps: AppInfo[], persist = true) => {
		const previous = pinsRef.current;
		pinsRef.current = apps;
		setPinnedApps(apps);
		if (!persist) return;
		// Writes go to the same file. Let older writes finish before sending newer ones.
		pinWriteRef.current = pinWriteRef.current
			.then(() => invoke<void>("save_pinned_apps", { apps }))
			.catch((error: unknown) => {
				console.error("Failed to save dock pins:", error);
				// Undo a failed change, unless a newer one has already replaced it.
				if (pinsRef.current === apps && previous) {
					pinsRef.current = previous;
					setPinnedApps(previous);
				}
				showActionError(error);
			});
	};
	const [activeApps, setActiveApps] = useState<WindowedApp[]>([]);
	const [installedApps, setInstalledApps] = useState<AppInfo[]>([]);
	const [trayApps, setTrayApps] = useState<TrayApp[]>([]);
	const iconsRef = useRef<Record<string, string>>({});
	const pendingIconsRef = useRef(new Set<string>());
	// Keys whose icon was fetched at dock size (256 px). The tray popup fetches the
	// smaller shell icon, so an app pinned after showing there fetches again.
	const largeIconKeysRef = useRef(new Set<string>());
	// Keys of the icons that belong to one window, to drop them when it closes.
	const windowIconKeysRef = useRef(new Set<string>());
	const iconGenerationRef = useRef(0);
	const [, setIconsTick] = useState(0);
	const iconsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	/** Icons arrive one by one: the bar is drawn once for all that come together. */
	const showIcons = () => {
		iconsTimer.current ??= setTimeout(() => {
			iconsTimer.current = null;
			setIconsTick((n) => n + 1);
		}, 50);
	};
	const [dockMode, setDockMode] = useState(() => {
		const raw = localStorage.getItem("bloom-dock-mode") || "smart";
		if (raw === "auto-hide") return "smart";
		return raw;
	});
	const [dockMonitorModes, setDockMonitorModes] = useState<MonitorModeOverrides>(() =>
		parseMonitorModes(localStorage.getItem(DOCK_MONITOR_MODES_KEY))
	);
	const effectiveDockMode = resolveBehaviorMode(dockMode, dockMonitorModes, monitorId, "smart");
	const [dockPreviewEnabled, setDockPreviewEnabled] = useState(
		() => localStorage.getItem("bloom-dock-preview-enabled") !== "false"
	);
	const [dockShowBackgroundApps, setDockShowBackgroundApps] = useState(
		() => localStorage.getItem("bloom-dock-show-background-apps") !== "false"
	);
	const [dockPerMonitorApps, setDockPerMonitorApps] = useState(
		() => localStorage.getItem(DOCK_PER_MONITOR_APPS_KEY) !== "false"
	);
	const [dockShowHiddenIcons, setDockShowHiddenIcons] = useState(
		() => localStorage.getItem("bloom-dock-show-hidden-icons") === "true"
	);
	const [hiddenBackgroundPaths, setHiddenBackgroundPaths] = useState<string[]>(() =>
		parseHiddenBackgroundPaths(localStorage.getItem("bloom-dock-hidden-background-paths"))
	);
	const [edgeShineEnabled, setEdgeShineEnabled] = useState(
		() => localStorage.getItem("bloom-edge-shine-enabled") !== "false"
	);
	const [dockIconOnly, setDockIconOnly] = useState(
		() => localStorage.getItem("bloom-dock-icon-only") === "true"
	);
	const [dockIconStyle, setDockIconStyle] = useState<DockIconStyle>(() =>
		parseIconStyle(localStorage.getItem("bloom-dock-icon-style"))
	);
	const wantedStyle = useRef(dockIconStyle);
	/** The Bloom icons show once their catalog is here. */
	const changeIconStyle = (style: DockIconStyle) => {
		wantedStyle.current = style;
		if (style !== "bloom") return setDockIconStyle(style);
		void loadCatalog().then(() => {
			if (wantedStyle.current === "bloom") setDockIconStyle("bloom");
		});
	};
	const [dockIconTone, setDockIconTone] = useState<BloomIconTone>(() =>
		parseIconTone(localStorage.getItem("bloom-dock-icon-tone"))
	);
	const [dockActiveStyle, setDockActiveStyle] = useState<DockActiveStyle>(() =>
		parseActiveStyle(localStorage.getItem("bloom-dock-active-style"))
	);
	/** The window in front. */
	const [frontWindow, setFrontWindow] = useState(0);
	const [dockBadges, setDockBadges] = useState(() =>
		parseBadges(localStorage.getItem("bloom-dock-badges"))
	);
	const [dockLens, setDockLens] = useState(
		() => localStorage.getItem("bloom-dock-lens") === "true"
	);
	const [lensMode, setLensMode] = useState(() => localStorage.getItem("bloom-dock-lens-mode"));
	const [lensPeak, setLensPeak] = useState(() => localStorage.getItem("bloom-dock-lens-peak"));
	const lensOptions = useMemo(() => parseLens(lensMode, lensPeak), [lensMode, lensPeak]);
	const [flowers, setFlowers] = useState(() => parseFlowers(localStorage.getItem(FLOWERS_KEY)));
	const flowersRef = useRef({ style: dockIconStyle, flowers });
	flowersRef.current = { style: dockIconStyle, flowers };
	const [badgeCounts, setBadgeCounts] = useState<Record<string, number>>({});
	const [dockSeparatorEnabled, setDockSeparatorEnabled] = useState(
		() => localStorage.getItem("bloom-dock-separator-enabled") !== "false"
	);
	const [dockAdaptive, setDockAdaptive] = useState(
		() => localStorage.getItem("bloom-dock-adaptive") === "true"
	);
	const [dockTaskView, setDockTaskView] = useState(
		() => localStorage.getItem("bloom-dock-task-view") === "true"
	);
	const [dockFolderStack, setDockFolderStack] = useState(
		() => localStorage.getItem("bloom-dock-folder-stack") === "true"
	);
	const [middleClick, setMiddleClick] = useState(
		() => localStorage.getItem("bloom-dock-middle-click") || "new"
	);
	const jumpList = useFlag("bloom-dock-jumplist-enabled", true);
	const minimizeFlies = useFlag("bloom-dock-minimize-fly");
	const launchAnim = parseLaunchAnim(useText("bloom-dock-launch-anim", "spring-hop")[0]);
	const auras = useFlag("bloom-dock-aura");
	const [badgeStyle] = useText("bloom-dock-badge-style", "classic");
	const showsProgress = useFlag("bloom-dock-progress", true);
	const showsDesktops = useFlag("bloom-dock-desktops");
	const showsWorkspaces = useFlag("bloom-dock-workspaces");
	const [clockCorner] = useText("bloom-dock-clock-corner", "auto");
	const [notchMode] = useText("bloom-notch-mode", "smart");
	/** Without the Island, the time has nowhere else to be. */
	const showsClock =
		clockCorner === "always" || (clockCorner === "auto" && notchMode === "off");
	const side = parseDockSide(useText("bloom-dock-side", "bottom")[0]);
	const shape = shapeAt(parseDockShape(useText("bloom-dock-shape", "docked")[0]), side);
	const radius = parseDockRadius(useText("bloom-dock-radius", "18")[0]);
	/** The row is a column at a side of the screen. */
	const upright = side !== "bottom";
	/** Each group of the row in a capsule of its own. */
	const split = shape === "split";
	/** Nothing behind the icons, or only a shelf. */
	const bare = shape === "borderless" || shape === "shelf-3d";
	const floating = shape === "floating" || split;
	const margin = dockMargin(shape);
	/** From right to left the row starts at the right: along it, everything is measured from
	 * where it starts. */
	const alongRow = (x: number) => (!upright && flow() === -1 ? window.innerWidth - x : x);
	const [labels] = useText("bloom-dock-labels", "icons");
	/** One button for each window. */
	const apart = labels === "ungrouped";
	const [separatorsText, setSeparatorsText] = useText("bloom-dock-separators", "[]");
	const separators = useMemo(() => parseSeparators(separatorsText), [separatorsText]);
	const batterySaver = useBatterySaver();
	useEffect(() => {
		// Pictures left over from before a reload of this window.
		invoke("clear_live_thumbnails", {
			targetLabel: getCurrentWebviewWindow().label
		}).catch(() => {});
	}, []);
	const [startIcon, setStartIcon] = useState(
		() => localStorage.getItem("bloom-start-icon") || "default"
	);
	const [dockExtrasPosition, setDockExtrasPosition] = useState(
		() => localStorage.getItem("bloom-dock-extras-position") || "off"
	);
	const [dockExtras, setDockExtras] = useState<DockExtra[]>([]);
	const lastExtrasRef = useRef<string | null>(null);
	const [dockExtrasRevision, setDockExtrasRevision] = useState(0);
	const [isMaximized, setIsMaximized] = useState(false);
	const [previewData, setPreviewData] = useState<{
		id: string;
		previews: PreviewWindow[];
	} | null>(null);
	const [isDockHovered, setIsDockHovered] = useState(false);
	const [isEdgeHovered, setIsEdgeHovered] = useState(false);
	const [isOverlapped, setIsOverlapped] = useState(false);
	const [systemVisible, setIsVisible] = useState(true);
	const [shellInteraction, setShellInteraction] = useState(false);
	const isVisible = systemVisible || shellInteraction;
	const [showAddPopup, setShowAddPopup] = useState(false);
	const [showTrayPopup, setShowTrayPopup] = useState(false);
	const [trayTooltip, setTrayTooltip] = useState<{
		id: string;
		name: string;
		left: number;
		top: number;
	} | null>(null);
	const popupOpen = showAddPopup || showTrayPopup;
	const [nativeMenuOpen, setNativeMenuOpen] = useState(false);
	const [over, setOver] = useState<Over | null>(null);
	/** Its box, for the window's click area. */
	const [overRect, setOverRect] = useState<RegionRect | null>(null);
	/** Draws again so the window's region lets go of a popup that is gone. */
	const [, trimRegion] = useState(0);
	const [dockGroups, setDockGroups] = useState(() =>
		parseGroups(localStorage.getItem("bloom-dock-groups"))
	);
	const [activeOrder, setActiveOrder] = useState<string[]>([]);
	const observedTrayPathsRef = useRef(new Set<string>());
	const [isDragging, setIsDragging] = useState(false);
	const isDraggingRef = useRef(isDragging);
	isDraggingRef.current = isDragging;
	/** The pinned icon that leaves the Dock if it is let go now. */
	const [liftedKey, setLiftedKey] = useState<string | null>(null);
	const lifted = useRef(false);
	const dragPointer = useRef(-1);
	const dragCancelled = useRef(false);
	const pinsBefore = useRef<AppInfo[]>([]);
	/** Closed programs that were just opened: their icons hop until a window shows up. */
	const [launching, setLaunching] = useState<{ key: string }[]>([]);
	const isLaunching = (key: string) => launching.some((launch) => launch.key === key);
	const lensOn = dockLens && !reducedMotion() && labels !== "names" && !apart;
	const lens = useMemo(() => createDockLens(() => dockRef.current), []);
	useEffect(() => lens.configure(lensOptions, side), [lensOptions, side]);
	/** How far the icons under the lens stick out of the bar. */
	const lensOver = lensOn ? lensOverflow(lensOptions) : 0;
	const [isReady, setIsReady] = useState(false);
	const [isImpacted, setIsImpacted] = useState(false);
	const [isExpanded, setIsExpanded] = useState(false);
	const [startupAnimating, setStartupAnimating] = useState(false);
	const [customIcons, setCustomIcons] = useState<Record<string, string>>({});
	const [toast, setToast] = useState<{
		text: string;
		action?: () => void;
		/** What its button says, if not that it takes the icon out. */
		label?: string;
	} | null>(null);
	const iconPickerTargetRef = useRef<string | null>(null);
	const toastTimerRef = useRef<any>(null);
	const dockRef = useRef<HTMLDivElement>(null);
	const trayButtonRef = useRef<HTMLButtonElement>(null);
	/** Where Add App or the hidden tray icons float (see anchorOver). */
	const [popupAt, setPopupAt] = useState<PopupAnchor>({ x: 0, bottom: 0, y: 0 });
	const pinnedItemsRef = useRef<AppInfo[]>([]);
	const handleAppClickRef = useRef<(app: AppInfo) => void>(() => {});
	// The interface scale is applied as webview zoom, so the dock is laid out and
	// rasterized at its real size. Scaling it with a CSS transform left icons
	// blurry while idle (#477).
	const [userScale, setScale] = useState(() =>
		parseFloat(localStorage.getItem("bloom-scale") || "1.0")
	);
	const [dockScale, setDockScale] = useState(() =>
		parseDockScale(localStorage.getItem("bloom-dock-scale"))
	);
	useEffect(() => {
		getCurrentWebview()
			.setZoom(userScale * dockScale)
			.catch(() => {});
	}, [userScale, dockScale]);
	const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth);
	const [viewportHeight, setViewportHeight] = useState(() => window.innerHeight);
	const updateDockRectRef = useRef<() => void>(() => {});

	useEffect(() => {
		const onResize = () => {
			setViewportWidth(window.innerWidth);
			setViewportHeight(window.innerHeight);
		};
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);

	// Add App floats over the middle of the bar; the hidden tray icons, over their
	// button. The bar changes size meanwhile: programs open and close.
	useLayoutEffect(() => {
		if (!popupOpen) return;
		const bar = dockRef.current!;
		const place = () => {
			const at = anchorOver((showTrayPopup && trayButtonRef.current) || bar);
			setPopupAt((prev) =>
				prev.x === at.x && prev.bottom === at.bottom && prev.y === at.y ? prev : at
			);
		};
		place();
		const observer = new ResizeObserver(place);
		observer.observe(bar);
		return () => observer.disconnect();
	}, [popupOpen, showTrayPopup, lensOver, side, margin, viewportWidth, viewportHeight]);

	const isCurrentlyHovered = isDockHovered || isEdgeHovered;
	const [interactionState, setInteractionState] = useState<"active" | "grace" | "none">("none");
	/** The bar has the keyboard (Win+T). */
	const [keyboard, setKeyboard] = useState(false);
	const isAnyInteraction =
		isCurrentlyHovered || !!over || popupOpen || nativeMenuOpen || keyboard || !!toast?.action;
	/** Counts the calls for attention, to bring a hidden bar out for a moment. */
	const [alertPeek, setAlertPeek] = useState(0);
	useEffect(() => {
		if (!alertPeek) return;
		const timer = setTimeout(() => setAlertPeek(0), 2500);
		return () => clearTimeout(timer);
	}, [alertPeek]);

	const previewTimerRef = useRef<any>(null);
	/** The last picture of each window and when it was last used, to show at once. */
	const thumbsRef = useRef(new Map<number, { image: string | null; lastFocused: number }>());
	/** When the last preview closed: the next one does not wait as long. */
	const previewClosedAt = useRef(-Infinity);

	useEffect(() => {
		if (isAnyInteraction) {
			setInteractionState("active");
		} else if (interactionState !== "none") {
			setInteractionState("grace");
			const timer = setTimeout(() => setInteractionState("none"), 800);
			return () => clearTimeout(timer);
		}
	}, [isAnyInteraction]);

	const onboardingReveal = useOnboardingReveal("dock");
	// Focus mode: always hidden, and the bottom edge doesn't reveal it.
	const [focusMode, setFocusMode] = useState(
		() => localStorage.getItem("bloom-focus-mode") === "true"
	);
	const isHidden =
		focusMode ||
		(!onboardingReveal &&
			!startupAnimating &&
			!alertPeek &&
			((effectiveDockMode === "smart" && isOverlapped && interactionState === "none") ||
				(effectiveDockMode === "peek" && interactionState === "none")));
	const dockEnabled = useFlag("bloom-dock-enabled", true);
	// Nothing of the bar shows, so what it draws can wait until it does.
	const barGone = !dockEnabled || !isReady || isHidden || !isVisible;

	// Adaptive mode (fixed dock only): stretch into a full-width taskbar while a
	// standard maximized window is in the foreground, so the reserved strip no
	// longer looks like a cut-out around the centered pill.
	const isAdaptive =
		dockAdaptive &&
		!split &&
		shape !== "borderless" &&
		effectiveDockMode === "fixed" &&
		isMaximized &&
		isExpanded &&
		!isHidden &&
		isVisible;
	const edgeLength = upright ? viewportHeight : viewportWidth;
	// Nearly full width: 24px margin per side.
	const adaptiveLength = edgeLength - 48;
	/** How long the open bar is, if not as long as what is in it. */
	const barLength = shape === "full-width" ? edgeLength : isAdaptive ? adaptiveLength : null;

	// The row never gets longer than that: with many programs, first the labels go and then
	// it shrinks.
	const [fit, setFit] = useState(1);
	const [labelsShown, setLabelsShown] = useState(true);
	const measureRow = () => {
		const all = (selector: string) =>
			Array.from(dockRef.current?.querySelectorAll<HTMLElement>(selector) ?? []);
		// What is not an icon keeps its size.
		const room = all("[data-dock-room]").reduce(
			(left, piece) => left - 12 - (upright ? piece.offsetHeight : piece.offsetWidth),
			(barLength ?? adaptiveLength) - Math.max(0, all(".dock-segment").length - 1) * CAPSULE_EXTRA
		);
		const [icons, dividers] = [".dock-icon-wrapper", ".dock-app-divider"].map(
			(selector) => all(selector).length
		);
		setFit(rowFit(room, icons, dividers));
		// Each with its margins (see .dock-label).
		const names = all(".dock-label").map((label) => label.offsetWidth + 11);
		setLabelsShown(labelsFit(room, icons, dividers, names));
	};
	const measureRowRef = useRef(measureRow);
	measureRowRef.current = measureRow;
	useLayoutEffect(measureRow);

	useEffect(() => {
		if (!dockEnabled || isReady) return;
		let cleared = false;

		const checkVisibility = async (): Promise<boolean> => {
			try {
				const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
				const visible = await getCurrentWebviewWindow().isVisible();
				if (visible) {
					setStartupAnimating(true);
					setIsReady(true);
					setTimeout(() => setIsImpacted(true), 280);
					setTimeout(() => setIsExpanded(true), 350);
					setTimeout(() => setStartupAnimating(false), 1500);
					return true;
				}
			} catch (_) {}
			return false;
		};

		// Keep polling until visible — no time cap, since Windows can take any
		// time to show it. A dock that is turned off waits for its setting instead.
		const interval = setInterval(async () => {
			if (cleared) return;
			if (await checkVisibility()) {
				clearInterval(interval);
				cleared = true;
			}
		}, 200);

		// Also attempt immediately
		checkVisibility().then((ok) => {
			if (ok) {
				clearInterval(interval);
				cleared = true;
			}
		});

		return () => {
			clearInterval(interval);
			cleared = true;
		};
	}, [dockEnabled]);

	/** Centre and end of each pinned icon along the bar, while it stays as it is. */
	const pinnedBoxesRef = useRef<{ centre: number; end: number }[] | null>(null);
	/** Where something starts and ends along the bar. */
	const spanOf = (element: Element) => {
		const { left, top, right, bottom } = element.getBoundingClientRect();
		return upright ? [top, bottom] : [alongRow(left), alongRow(right)].sort((a, b) => a - b);
	};
	const pinnedBoxes = () =>
		(pinnedBoxesRef.current ??= Array.from(
			document.querySelectorAll<HTMLElement>("[data-dock-pinned]"),
			(element) => {
				const [start, end] = spanOf(element);
				return { centre: (start + end) / 2, end };
			}
		));
	const pinnedCenters = () => pinnedBoxes().map((box) => box.centre);
	const lensLift = isDockHovered ? lensOver : 0;

	// While the bar grows, folds or slides away nothing is measured: what Rust hears at
	// the start covers where it is and where it goes, and at the end, where it rests.
	const barMoving = useRef(false);
	const moveTimer = useRef(0);
	const settleBar = () => {
		barMoving.current = false;
		clearTimeout(moveTimer.current);
		updateDockRectRef.current();
	};
	const moveBar = () => {
		barMoving.current = true;
		clearTimeout(moveTimer.current);
		// An animation that another one replaces may never say that it is over.
		moveTimer.current = window.setTimeout(settleBar, 1200);
	};
	useLayoutEffect(moveBar, [isReady, isVisible, isHidden, isExpanded, isAdaptive]);

	// Windows' own glass behind the bar (`bloom-backdrop-mode`). It fills the window's whole
	// region, so what is dragged all over the window goes without it.
	const [backdrop] = useText("bloom-backdrop-mode", "none");
	const glassMode = isDragging || bare ? "none" : backdrop;
	const [glass, setGlass] = useState(false);
	useEffect(() => {
		let stale = false;
		const { label } = getCurrentWebviewWindow();
		invoke<boolean>("apply_window_backdrop", { label, mode: glassMode })
			.catch((error) => {
				console.warn("Could not change the glass of the Dock:", error);
				return false;
			})
			.then((applied) => {
				if (!stale) setGlass(!!applied && glassMode !== "none");
			});
		return () => {
			stale = true;
		};
	}, [glassMode]);
	/** Where the bar rests, and what cuts the window to it when it has glass. */
	const restingBar = useRef<RegionRect | null>(null);
	const sendRegionRef = useRef<() => void>(() => {});

	useEffect(() => {
		let lastGeometry = "";
		const updateRect = () => {
			pinnedBoxesRef.current = null;
			const bar = dockRef.current;
			if (!bar) return;
			const room = { width: window.innerWidth, height: window.innerHeight };
			// As a plain object: a DOMRect is empty when it is spread.
			const box = unionRect(bar.getBoundingClientRect());
			const content = bar.querySelector<HTMLElement>(".dock-reorder-container");
			const style = getComputedStyle(bar);
			const padX = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
			const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
			const along = upright ? room.height : room.width;
			// The glass of the last capsule sticks out of the row.
			const capsules = Array.from(bar.querySelectorAll<HTMLElement>(".dock-segment"), layoutRect);
			const row = capsules.length ? unionRect(capsules[0], ...capsules) : null;
			// What the bar takes of its edge once open, however it is now.
			const span = !content
				? null
				: shape === "full-width"
					? { x: 0, width: along }
					: upright
						? dockOverlapSpan(along, row?.height ?? content.offsetHeight, padY)
						: dockOverlapSpan(along, row?.width ?? content.scrollWidth, padX);
			const isOpen = isExpanded && !isHidden && isVisible;
			const depth = !content
				? 0
				: upright
					? content.offsetWidth + padX
					: content.offsetHeight + padY;
			const rest =
				span && isOpen ? barBox(room, side, barLength ?? span.width, depth, margin) : null;
			restingBar.current = rest;
			let rect: RegionRect = barMoving.current && rest ? unionRect(box, rest) : box;
			// A click thrown against the edge of the screen still gets to the icon.
			if (floating && isOpen) rect = reachEdge(rect, side, room);
			// Out of the bar it takes clicks only where the preview of the windows, the icons
			// under the lens or a toast with a button reach.
			const parts = [growBar(rect, side, lensLift)];
			for (const preview of previewData ? bar.querySelectorAll(".dock-preview") : []) {
				const { x, y, width, height } = preview.getBoundingClientRect();
				parts.push(
					upright
						? { x, y, width, height }
						: { x: rect.x - 500, y, width: rect.width + 1000, height }
				);
			}
			const button = toast?.action ? document.querySelector(".dock-toast") : null;
			if (button) {
				const { x, y, width, height } = button.getBoundingClientRect();
				parts.push({ x, y: y - 10, width, height: height + 10 });
			}
			// A dragged icon goes anywhere in the window.
			const hit = isDragging ? { x: 0, y: 0, ...room } : unionRect(parts[0], ...parts.slice(1));
			const [x, y] = [Math.round(hit.x), Math.round(hit.y)];
			const geometry = {
				rect: {
					x,
					y,
					width: Math.round(hit.x + hit.width) - x,
					height: Math.round(hit.y + hit.height) - y
				},
				overlapRect:
					span &&
					(upright
						? { x: Math.round(box.x), width: Math.round(box.width), y: span.x, height: span.width }
						: { ...span, y: Math.round(box.y), height: Math.round(box.height) }),
				scale: window.devicePixelRatio
			};
			const key = JSON.stringify(geometry);
			if (key !== lastGeometry) {
				lastGeometry = key;
				invoke("update_dock_rect", geometry).catch(() => {
					if (lastGeometry === key) lastGeometry = "";
				});
			}
			lens.refresh();
			if (glass || split) sendRegionRef.current();
		};

		updateDockRectRef.current = updateRect;
		updateRect();
		window.addEventListener("resize", updateRect);
		const observer = new ResizeObserver(() => {
			if (barMoving.current) return;
			measureRowRef.current();
			updateRect();
		});
		if (dockRef.current) observer.observe(dockRef.current);
		const content = dockRef.current?.querySelector(".dock-reorder-container");
		if (content) observer.observe(content);

		return () => {
			updateDockRectRef.current = () => {};
			window.removeEventListener("resize", updateRect);
			observer.disconnect();
		};
	}, [
		pinnedApps,
		activeApps,
		isVisible,
		isHidden,
		isExpanded,
		isAdaptive,
		previewData,
		toast,
		lensLift,
		glass,
		isDragging,
		side,
		shape,
		barLength,
		monitorId,
		viewportWidth,
		viewportHeight
	]);

	useEffect(() => {
		if (lensOn) return lens.stop;
	}, [lensOn]);

	// The lens lets go while icons are rearranged, and stays put under an open menu.
	useEffect(() => {
		if (!isDragging && (isDockHovered || over)) return;
		if (!split || isDragging) return lens.leave();
		// Between two capsules the pointer is out of the Dock for a moment.
		const timer = setTimeout(lens.leave, CROSS_MS);
		return () => clearTimeout(timer);
	}, [isDragging, isDockHovered, over]);

	// In capsules the lens stretches a glass that is not seen, and each one follows its icons.
	const lensProbe = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const probe = lensProbe.current;
		const bar = dockRef.current;
		if (!probe || !bar || !lensOn) return;
		const observer = new MutationObserver(() => stretchCapsules(bar, probe, upright));
		observer.observe(probe, { attributes: true, attributeFilter: ["style"] });
		return () => observer.disconnect();
	}, [split, lensOn, upright, isExpanded, isHidden, isVisible]);

	useEffect(() => {
		let disposed = false;
		let refreshRequest = 0;
		const refreshPins = () => {
			const request = ++refreshRequest;
			void refreshDockPins(
				() => {
					if (disposed || request !== refreshRequest) return null;
					// A migrated identity changes the keys of the icons. Apply it after the drop.
					if (reorderingPins.current) {
						refreshAfterReorder.current = refreshPins;
						return null;
					}
					return pinsRef.current;
				},
				(apps) => invoke<AppInfo[]>("refresh_pinned_apps", { apps }),
				(apps) => {
					updatePins(apps);
					apps.forEach((app) => fetchAppIcon(app));
				}
			).catch(console.error);
		};
		const loadInstalledApps = () =>
			invoke<AppInfo[]>("get_installed_apps")
				.then(setInstalledApps)
				.catch(() => {});
		const init = async () => {
			const settings: any = getBootSettings() ?? (await invoke("load_settings").catch(() => ({})));
			const getVal = (key: string, fallback: string | null = null) => {
				const val = settings[key];
				if (val !== undefined && val !== null) return String(val);
				const local = localStorage.getItem(key);
				if (local !== null) return local;
				return fallback;
			};

			setLocale(resolveLanguage(getVal("bloom-language")));

			setFocusMode(getVal("bloom-focus-mode", "false") === "true");
			const dMode = getVal("bloom-dock-mode", "smart");
			if (dMode) {
				const mapped = dMode === "auto-hide" ? "smart" : dMode;
				setDockMode(mapped);
			}
			setDockMonitorModes(parseMonitorModes(getVal(DOCK_MONITOR_MODES_KEY, "{}")));

			const preview = getVal("bloom-dock-preview-enabled", "true");
			setDockPreviewEnabled(preview === "true");
			setDockShowBackgroundApps(getVal("bloom-dock-show-background-apps") !== "false");
			setDockPerMonitorApps(getVal(DOCK_PER_MONITOR_APPS_KEY, "true") !== "false");
			setDockShowHiddenIcons(getVal("bloom-dock-show-hidden-icons") === "true");
			setHiddenBackgroundPaths(
				parseHiddenBackgroundPaths(getVal("bloom-dock-hidden-background-paths"))
			);
			setEdgeShineEnabled(getVal("bloom-edge-shine-enabled", "true") !== "false");

			const iconOnly = getVal("bloom-dock-icon-only", "false");
			setDockIconOnly(iconOnly === "true");
			changeIconStyle(parseIconStyle(getVal("bloom-dock-icon-style")));
			setDockIconTone(parseIconTone(getVal("bloom-dock-icon-tone")));
			setDockActiveStyle(parseActiveStyle(getVal("bloom-dock-active-style")));
			setDockBadges(parseBadges(getVal("bloom-dock-badges")));
			setDockLens(getVal("bloom-dock-lens", "false") === "true");
			setLensMode(getVal("bloom-dock-lens-mode"));
			setLensPeak(getVal("bloom-dock-lens-peak"));
			setDockScale(parseDockScale(getVal("bloom-dock-scale")));
			setFlowers(parseFlowers(getVal(FLOWERS_KEY)));
			setDockGroups(parseGroups(getVal("bloom-dock-groups")));

			const separator = getVal("bloom-dock-separator-enabled", "true");
			setDockSeparatorEnabled(separator === "true");

			const adaptive = getVal("bloom-dock-adaptive", "false");
			setDockAdaptive(adaptive === "true");
			setDockTaskView(getVal("bloom-dock-task-view", "false") === "true");
			setDockFolderStack(getVal("bloom-dock-folder-stack", "false") === "true");

			const startIconVal = getVal("bloom-start-icon", "default") || "default";
			setStartIcon(startIconVal);

			const extrasPosition = getVal("bloom-dock-extras-position", "off");
			if (extrasPosition) setDockExtrasPosition(extrasPosition);

			const scaleVal = getVal("bloom-scale");
			if (scaleVal !== null) setScale(parseFloat(scaleVal));

			const pinned = await invoke<AppInfo[]>("load_pinned_apps", { raw: true });
			if (disposed || pinsRef.current) return;
			updatePins(
				pinned.map((a) => ({ ...a, is_pinned: true })),
				false
			);
			refreshPins();
			pinned.forEach((app) => fetchAppIcon(app));

			// Also warms the cache in the background, so the add-app popup opens
			// with data ready instead of waiting on the scan.
			loadInstalledApps();

			// Load custom icons
			try {
				const icons = await invoke<Record<string, string>>("get_custom_icons");
				setCustomIcons(icons);
			} catch (_) {}
		};
		init();

		// The installed-apps scan finishes after the first load; pins saved under
		// their executable's name then get their Start menu name, and web apps
		// pinned as their browser get the web app's id.
		const unlistenInstalledApps = listen("installed-apps-updated", () => {
			refreshPins();
			loadInstalledApps();
		});

		// A profile switch, or the dock of another display, changed the pinned apps.
		// This dock's own saves are announced too: those bring nothing new.
		const unlistenPinnedApps = listen("pinned-apps-changed", async () => {
			try {
				const pinned = await invoke<AppInfo[]>("load_pinned_apps");
				if (disposed || reorderingPins.current) return;
				const current = pinsRef.current ?? [];
				if (
					pinned.length === current.length &&
					pinned.every((app, index) => itemKey(app) === itemKey(current[index]))
				)
					return;
				updatePins(
					pinned.map((a) => ({ ...a, is_pinned: true })),
					false
				);
				pinned.forEach((app) => fetchAppIcon(app));
			} catch (_) {}
		});

		const unlistenOverlap = listen<boolean>("dock-overlap", (event) => {
			setIsOverlapped(event.payload);
		});

		const unlistenEdgeHover = listen<boolean>("dock-edge-hover", (event) => {
			setIsEdgeHovered(event.payload);
		});

		const unlistenVisibility = listen<boolean>("visibility-change", (event) => {
			setIsVisible(event.payload);
		});

		const unlistenMaximized = listen<boolean>("dock-maximized", (event) => {
			setIsMaximized(event.payload);
		});

		return () => {
			disposed = true;
			unlistenOverlap.then((f) => f());
			unlistenInstalledApps.then((f) => f());
			unlistenPinnedApps.then((f) => f());
			unlistenEdgeHover.then((f) => f());
			unlistenVisibility.then((f) => f());
			unlistenMaximized.then((f) => f());
		};
	}, []);

	useSettingsSync({
		"bloom-dock-mode": {
			set: (v) => setDockMode(v === "auto-hide" ? "smart" : v),
			defaultValue: "smart"
		},
		[DOCK_MONITOR_MODES_KEY]: {
			set: (value) => setDockMonitorModes(parseMonitorModes(value)),
			defaultValue: "{}"
		},
		"bloom-focus-mode": setFocusMode,
		"bloom-dock-preview-enabled": { set: setDockPreviewEnabled, defaultValue: true },
		"bloom-dock-show-background-apps": { set: setDockShowBackgroundApps, defaultValue: true },
		[DOCK_PER_MONITOR_APPS_KEY]: { set: setDockPerMonitorApps, defaultValue: true },
		"bloom-dock-show-hidden-icons": { set: setDockShowHiddenIcons, defaultValue: false },
		"bloom-dock-hidden-background-paths": {
			set: (value) => setHiddenBackgroundPaths(parseHiddenBackgroundPaths(value)),
			defaultValue: []
		},
		"bloom-edge-shine-enabled": { set: setEdgeShineEnabled, defaultValue: true },
		"bloom-dock-icon-only": { set: setDockIconOnly, defaultValue: false },
		"bloom-dock-icon-style": {
			set: (v) => changeIconStyle(parseIconStyle(String(v))),
			defaultValue: "system"
		},
		"bloom-dock-icon-tone": {
			set: (v) => setDockIconTone(parseIconTone(String(v))),
			defaultValue: "color"
		},
		"bloom-dock-active-style": {
			set: (v) => setDockActiveStyle(parseActiveStyle(String(v))),
			defaultValue: "line"
		},
		"bloom-dock-badges": {
			set: (v) => setDockBadges(parseBadges(String(v))),
			defaultValue: false
		},
		"bloom-dock-lens": { set: setDockLens, defaultValue: false },
		"bloom-dock-lens-mode": {
			set: (v) => setLensMode(String(v)),
			defaultValue: LENS_DEFAULTS.mode
		},
		"bloom-dock-lens-peak": {
			set: (v) => setLensPeak(String(v)),
			defaultValue: LENS_DEFAULTS.peak
		},
		"bloom-dock-scale": { set: (v) => setDockScale(parseDockScale(v)), defaultValue: 1 },
		[FLOWERS_KEY]: {
			set: (v) => setFlowers(parseFlowers(v)),
			defaultValue: "{}",
			raw: true
		},
		"bloom-dock-groups": {
			set: (v) => setDockGroups(parseGroups(String(v))),
			defaultValue: "[]"
		},
		"bloom-dock-separator-enabled": { set: setDockSeparatorEnabled, defaultValue: true },
		"bloom-dock-adaptive": { set: setDockAdaptive, defaultValue: false },
		"bloom-dock-task-view": { set: setDockTaskView, defaultValue: false },
		"bloom-dock-middle-click": {
			set: (v) => setMiddleClick(String(v)),
			defaultValue: "new"
		},
		"bloom-dock-folder-stack": { set: setDockFolderStack, defaultValue: false },
		"bloom-start-icon": { set: setStartIcon, defaultValue: "default" },
		"bloom-scale": { set: setScale, defaultValue: 1 },
		"bloom-language": {
			set: (value) => setLocale(resolveLanguage(String(value))),
			defaultValue: "system"
		},
		"bloom-dock-extras-position": { set: setDockExtrasPosition, defaultValue: "off" },
		"bloom-dock-extras-drives": {
			set: () => setDockExtrasRevision((r) => r + 1),
			defaultValue: ""
		},
		"bloom-dock-extras-recycle-bin": {
			set: () => setDockExtrasRevision((r) => r + 1),
			defaultValue: ""
		},
		"bloom-dock-extras-hidden-drives": {
			set: () => setDockExtrasRevision((r) => r + 1),
			defaultValue: ""
		},
		"bloom-dock-extras-folders": {
			set: () => setDockExtrasRevision((r) => r + 1),
			defaultValue: ""
		},
		"bloom-dock-extras-custom-folders": {
			set: () => setDockExtrasRevision((r) => r + 1),
			defaultValue: ""
		}
	});

	// The program in front. While a menu or a popup of the Dock has the keyboard,
	// it is still the one the user was in.
	const holdsKeyboard = useRef(false);
	holdsKeyboard.current = !!over || popupOpen || nativeMenuOpen || keyboard || liftedKey !== null;
	const frontRef = useRef(frontWindow);
	frontRef.current = frontWindow;
	/** The windows calling for attention. */
	const [calling, setCalling] = useState<ReadonlySet<number>>(new Set());
	const flashAlerts = useFlag("bloom-dock-flash-alerts", true);
	const stopCalling = (gone: (hwnd: number) => boolean) =>
		setCalling((now) => {
			const next = [...now].filter((hwnd) => !gone(hwnd));
			return next.length === now.size ? now : new Set(next);
		});
	useEffect(() => {
		let heard = false;
		const unlisten = listen<number>("active-window-changed", ({ payload }) => {
			heard = true;
			stopCalling((hwnd) => hwnd === payload);
			if (!holdsKeyboard.current) setFrontWindow(payload);
		});
		invoke<number>("get_active_window_hwnd")
			.then((hwnd) => {
				if (!heard) setFrontWindow(hwnd);
			})
			.catch(() => {});
		return () => {
			unlisten.then((f) => f());
		};
	}, []);

	useEffect(() => {
		if (dockExtrasPosition === "off") {
			setDockExtras([]);
			lastExtrasRef.current = null;
			return;
		}
		let stopped = false;
		let loadSeq = 0;
		const load = async () => {
			const seq = ++loadSeq;
			try {
				const extras = await invoke<DockExtra[]>("get_dock_extras");
				// A slow load must never overwrite a newer one that already landed.
				if (stopped || seq !== loadSeq) return;
				// Skip the state update when the poll found nothing new.
				const serialized = JSON.stringify(extras);
				if (serialized === lastExtrasRef.current) return;
				lastExtrasRef.current = serialized;
				setDockExtras(extras);
			} catch (e) {
				console.error("Failed to load dock extras:", e);
			}
		};
		load();

		// Drives can be plugged in or removed at any time; converge like the
		// window list does instead of trusting a one-shot fetch.
		const interval = barGone ? undefined : setInterval(load, 10000);
		return () => {
			stopped = true;
			clearInterval(interval);
		};
	}, [dockExtrasPosition, dockExtrasRevision, barGone]);

	const pollRef = useRef<() => void>(() => {});
	useEffect(() => {
		if (!dockEnabled) return;
		let pollSeq = 0;
		let stopped = false;

		const poll = async () => {
			if (isDraggingRef.current) return;
			const seq = ++pollSeq;
			let windows: AppInfo[];
			let tray: TrayApp[];
			try {
				[windows, tray] = await Promise.all([
					invoke<AppInfo[]>("get_active_windows"),
					invoke<TrayApp[]>("get_tray_apps").catch(() => [])
				]);
			} catch (error) {
				console.error("Failed to refresh dock apps:", error);
				return;
			}
			// Ignore responses that arrive out of order: an older poll must never
			// overwrite a newer state, which would resurrect closed apps.
			if (stopped || seq !== pollSeq) return;
			setTrayApps((prev) => (JSON.stringify(prev) === JSON.stringify(tray) ? prev : tray));
			const selected = selectDockTrayApps(windows, tray, observedTrayPathsRef.current, (app) =>
				pinnedApps.some((pinned) =>
					isSameApp(pinned, {
						name: app.name,
						path: app.path,
						icon: null,
						is_running: true,
						executable: fileOf(app.path)
					})
				)
			);
			observedTrayPathsRef.current = selected.observed;
			const merged = mergeTrayApps(windows, selected.visible);
			// Background/tray-only apps belong to the first dock in
			// per-display list mode; pinned apps stay on every dock.
			const running =
				dockPerMonitorApps && !isFirstDock ? merged.filter((app) => !app.is_background) : merged;
			setActiveApps((prev) => (sameRunningApps(prev, running) ? prev : running));

			setActiveOrder((prev) => {
				const newPaths = running.map((r) => appIdentity(r.path, r.executable, r.name));
				const existingPaths = prev.filter((p) => newPaths.includes(p));
				const addedPaths = newPaths.filter((p) => !prev.includes(p));
				const next = [...existingPaths, ...addedPaths];
				return next.length === prev.length && next.every((path, i) => path === prev[i])
					? prev
					: next;
			});

			const open = new Set(
				running.flatMap((app) => windowsOf(app).map((hwnd) => `${app.path}-${hwnd}`))
			);
			const openWindows = new Set(running.flatMap(windowsOf));
			stopCalling((hwnd) => !openWindows.has(hwnd));
			for (const hwnd of windowLooks.current.keys())
				if (!openWindows.has(hwnd)) windowLooks.current.delete(hwnd);
			for (const key of windowIconKeysRef.current) {
				if (open.has(key)) continue;
				windowIconKeysRef.current.delete(key);
				largeIconKeysRef.current.delete(key);
				delete iconsRef.current[key];
			}
			pinnedApps.forEach((app) => fetchAppIcon(app));
			running.forEach((app) => fetchAppIcon(app, app.hwnd));
		};

		poll();
		pollRef.current = poll;

		const unlistenWindowChange = listen("windows-changed", () => {
			poll();
		});
		const unlistenDockApps = listen("dock-apps-changed", () => {
			poll();
		});

		// Safety net: even if a window event is missed, converge on the real state
		const interval = barGone ? undefined : setInterval(poll, 10000);

		return () => {
			stopped = true;
			clearInterval(interval);
			unlistenWindowChange.then((f) => f());
			unlistenDockApps.then((f) => f());
		};
	}, [pinnedApps, barGone, dockEnabled, monitorId, dockPerMonitorApps, isFirstDock]);

	// What changed while an icon was being dragged.
	useEffect(() => {
		if (!isDragging) pollRef.current();
	}, [isDragging]);

	/** Whether the catalog has a flower for it, and so its own icon is not needed. */
	const hasFlower = (name: string, path: string) => {
		const { style, flowers } = flowersRef.current;
		return (
			style === "bloom" &&
			!isBloomItself({ name, path }) &&
			!!flowerCatalog()?.bloomLook(name, path, flowers).app
		);
	};
	const fetchAppIcon = (app: AppInfo, hwnd?: number) => {
		if (!hasFlower(app.name, app.executable ?? app.path))
			void fetchIcon(app.path, app.name, hwnd, true);
	};

	const fetchIcon = async (path: string, name?: string, hwnd?: number, large = false) => {
		// This is an internal launch target, not an executable the shell can resolve.
		if (path === "bloom-settings") return;
		const isHost = isBrowserHost(path);
		const cacheKey =
			isHost && name ? `${path}:${name.toLowerCase()}` : hwnd ? `${path}-${hwnd}` : path;

		const cached = iconsRef.current[cacheKey] && (!large || largeIconKeysRef.current.has(cacheKey));
		if (cached || pendingIconsRef.current.has(cacheKey)) return;
		pendingIconsRef.current.add(cacheKey);
		const generation = iconGenerationRef.current;
		try {
			const icon = await invoke<string | null>("get_app_icon", {
				path,
				name: name || null,
				hwnd: hwnd || null,
				large
			});
			if (icon && generation === iconGenerationRef.current) {
				iconsRef.current[cacheKey] = icon;
				if (cacheKey === `${path}-${hwnd}`) windowIconKeysRef.current.add(cacheKey);
				if (large) largeIconKeysRef.current.add(cacheKey);
				if (!isHost) iconsRef.current[path] = icon;
				showIcons();
			}
		} catch (e) {
			console.error(`Failed to fetch icon for ${path}:`, e);
		} finally {
			// Window changes and the existing poll retry missing icons. Only an
			// actual in-flight request is excluded; no timer can retain a stale HWND.
			if (generation === iconGenerationRef.current) pendingIconsRef.current.delete(cacheKey);
		}
	};

	// Apps de grupos que no están fijadas ni abiertas: pedir su ícono una vez por ruta.
	const groupPathsKey = dockGroups
		.flatMap((g) => (g.folder ? g.apps : g.apps.slice(0, 4)))
		.join("\n");
	useEffect(() => {
		if (!groupPathsKey) return;
		for (const path of new Set(groupPathsKey.split("\n"))) {
			if (!iconsRef.current[path]) fetchIcon(path);
		}
	}, [groupPathsKey]);

	// Another style, or a flower that now shows the real icon, needs the ones skipped before.
	useEffect(() => {
		pinnedApps.forEach((app) => fetchAppIcon(app));
		activeApps.forEach((app) => fetchAppIcon(app, app.hwnd));
	}, [dockIconStyle, flowers]);

	const handleClearIconCache = async () => {
		try {
			await invoke("clear_icon_cache");
			iconGenerationRef.current += 1;
			pendingIconsRef.current.clear();
			largeIconKeysRef.current.clear();
			iconsRef.current = {};
			setIconsTick((t) => t + 1);
			pinnedApps.forEach((app) => fetchAppIcon(app));
			activeApps.forEach((app) => fetchAppIcon(app, app.hwnd));
			for (const path of new Set(groupPathsKey ? groupPathsKey.split("\n") : [])) fetchIcon(path);
		} catch (e) {
			console.error("Failed to clear icon cache:", e);
		}
	};

	const handleIconFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		const target = iconPickerTargetRef.current;
		if (!file || !target) return;

		const reader = new FileReader();
		reader.onload = async () => {
			const dataUri = reader.result as string;
			try {
				const newIcon = await invoke<string>("set_custom_icon", {
					cacheKey: target,
					iconData: dataUri
				});
				setCustomIcons((prev) => ({ ...prev, [target]: newIcon }));
			} catch (err) {
				console.error("Failed to set custom icon:", err);
				showActionError(errorMessage(err, t("dock.toast.setIconFailed")), true);
			}
		};
		reader.readAsDataURL(file);
		e.target.value = "";
	};

	const handleRemoveCustomIcon = async (app: AppInfo) => {
		try {
			await invoke("remove_custom_icon", { path: app.path, name: app.name || null });
			const isHost = isBrowserHost(app.path);
			const ck =
				isHost && app.name
					? `${app.path}:${app.name.toLowerCase()}`
					: app.hwnd
						? `${app.path}-${app.hwnd}`
						: app.path;
			setCustomIcons((prev) => {
				const next = { ...prev };
				delete next[ck];
				delete next[app.path];
				return next;
			});
			// Invalidate only this app's cached icon and re-fetch only this app
			delete iconsRef.current[ck];
			delete iconsRef.current[app.path];
			if (app.hwnd) delete iconsRef.current[`${app.path}-${app.hwnd}`];
			setIconsTick((t) => t + 1);
			fetchIcon(app.path, app.name, app.hwnd, true);
		} catch (err) {
			console.error("Failed to remove custom icon:", err);
		}
	};

	const handleClosePreview = async (hwnd: number) => {
		try {
			await invoke("close_single_window", { hwnd });
			// Windows can reject or defer WM_CLOSE. The window list removes
			// the card only when that window disappears from the dock.
		} catch (err) {
			console.error("Failed to close window:", err);
			showActionError(err);
		}
	};

	const stopLaunch = (key: string) =>
		setLaunching((all) => all.filter((launch) => launch.key !== key));
	/** Hops the icon of a program that is opening, for 6 s at most. */
	const startLaunch = (key: string) => {
		const launch = { key };
		setLaunching((all) => [...all, launch]);
		setTimeout(() => setLaunching((all) => all.filter((other) => other !== launch)), 6000);
	};

	const handleAppClick = async (app: AppInfo) => {
		try {
			if (app.path === "start") {
				await invoke("open_app", { appName: "start" });
			} else if (app.is_background && app.tray_ids?.length) {
				await activateTrayApp(app.tray_ids);
			} else if (app.all_hwnds && app.all_hwnds.length > 1) {
				// Several windows: bring the most recent forward, then cycle.
				await invoke("focus_app_windows", { hwnds: app.all_hwnds.map(([hwnd]) => hwnd) });
			} else if (app.hwnd) {
				// A click on the one in front minimizes it.
				if (minimizeFlies && app.hwnd === frontRef.current && !reducedMotion() && !batterySaver)
					await minimizeToIcon(app.hwnd);
				else await invoke("focus_window", { hwnd: app.hwnd });
			} else {
				startLaunch(itemKey(app));
				await invoke("open_app", { appName: app.path });
			}
		} catch (e) {
			stopLaunch(itemKey(app));
			console.error(`Failed to interact with ${app.name}:`, e);
			showOpenError(app, e);
		}
	};

	/** Minimizes a window, and the overlay of this display makes its picture fly to its icon. */
	const minimizeToIcon = async (hwnd: number) => {
		const { image_url: image, ...from } = await invoke<RegionRect & { image_url: string }>(
			"minimize_window_with_capture",
			{ hwnd }
		);
		// The next click brings it back, even if no other window came to the front.
		setFrontWindow((now) => (now === hwnd ? 0 : now));
		const id = [...shownItems].find(([, app]) => windowsOf(app).includes(hwnd))?.[0];
		const icon =
			id && dockRef.current?.querySelector(`[data-dock-key="${CSS.escape(id)}"] > .dock-icon`);
		if (!image || !icon || !monitorContext) return;
		const flight = flightToIcon(
			from,
			icon.getBoundingClientRect(),
			side,
			viewport,
			monitorContext.monitor,
			window.devicePixelRatio
		);
		if (flight) await emitTo(overlayLabel(), "bloom-minimize-fly", { image, ...flight });
	};

	const handleNewInstance = async (app: AppInfo) => {
		if (!app || app.path === "start") return;
		try {
			await invoke("launch_new_instance", { appPath: app.path, appName: app.name });
		} catch (e) {
			console.error(`Failed to launch a new instance of ${app.name}:`, e);
			showOpenError(app, e);
		}
	};

	/** Where a program is on disk; nothing for Store apps, web apps and Bloom's own. */
	const fileOfApp = (app: AppInfo) =>
		[app.path, app.icon_path, app.executable].find(
			(path) => path && /^[a-z]:[\\/]/i.test(path) && !/applicationframehost/i.test(path)
		);

	const runAsAdmin = (app: AppInfo) => {
		const path = fileOfApp(app);
		// Windows asks first, and saying no there is not a failure of the Dock.
		if (path) invoke("launch_app_as_admin", { path, args: null }).catch(console.error);
		else void handleNewInstance(app);
	};

	/** A click on a program's icon. Windows' own double click counts as one, but
	 * where clicking goes through the program's windows. */
	const clickApp = (app: AppInfo, e: React.MouseEvent) => {
		if (e.detail > 1 && windowsOf(app).length < 2) return;
		if (!e.shiftKey || app.path === "start") return void handleAppClick(app);
		if (e.ctrlKey) runAsAdmin(app);
		else void handleNewInstance(app);
	};

	// Middle-click opens a new instance, matching the native taskbar. The
	// mousedown preventDefault suppresses Chromium's autoscroll cursor.
	const handleMiddleClick = (e: React.MouseEvent, app: AppInfo) => {
		if (e.button !== 1) return;
		e.preventDefault();
		e.stopPropagation();
		const hwnds = windowsOf(app);
		if (middleClick !== "close" || app.is_background || !hwnds.length)
			return void handleNewInstance(app);
		const hwnd = hwnds.includes(frontWindow) ? frontWindow : hwnds[0];
		invoke("close_window", { hwnd }).catch(showActionError);
	};

	/** Pins apps at `index` among the stored pins (the end by default),
	 * skipping any already pinned under another entry shape. */
	const insertPins = (apps: AppInfo[], index?: number) => {
		const current = pinsRef.current;
		if (!current) return;
		const added: AppInfo[] = [];
		for (const app of apps) {
			if ([...current, ...added].some((a) => isSameApp(a, app))) continue;
			added.push({ ...app, is_pinned: true, is_running: false, hwnd: undefined });
		}
		if (!added.length) return;
		const at = index === undefined ? current.length : Math.max(0, Math.min(index, current.length));
		updatePins([...current.slice(0, at), ...added, ...current.slice(at)]);
		added.forEach((pin) => fetchAppIcon(pin));
	};

	/** Pins a running app, as its context menu's Pin does. */
	const pinRunningApp = async (app: AppInfo, index?: number) => {
		if (!pinsRef.current || app.path === "start") return;
		// Fuzzy guard: the same app pinned via another entry shape (running
		// window vs installed shortcut) must never create a duplicate.
		if (pinsRef.current.some((a) => isSameApp(a, app))) return;
		// A web app's window carries the web app's id as its path. One that
		// doesn't (an unusual browser) is its browser's process: pin the
		// installed web app with its name instead.
		const installed = await invoke<AppInfo[]>("get_installed_apps").catch(() => []);
		const pin = pinnableApp(app, installed);
		// Not in the list yet (installed a moment ago): scan again, and the
		// pin is repaired when the new list arrives.
		if (pin === app && isBrowserHost(app.path)) invoke("refresh_installed_apps").catch(() => {});
		insertPins([pin], index);
	};

	const togglePin = async (app: AppInfo) => {
		if (!pinsRef.current || app.path === "start") return;
		if (app.is_pinned) {
			updatePins(pinsRef.current.filter((a) => itemKey(a) !== itemKey(app)));
		} else {
			await pinRunningApp(app);
		}
	};

	/** Takes out a pin that was dragged away, and offers to put it back where it was. */
	const unpinDragged = (app: AppInfo) => {
		const before = pinsBefore.current;
		const pin = before.find((other) => itemKey(other) === itemKey(app));
		if (!pin) return;
		updatePins(before.filter((other) => other !== pin));
		const undo = () => {
			setToast(null);
			const pins = pinsRef.current;
			// Meanwhile it may have been pinned again, by its window for example.
			const again = pins?.some(
				(other) => isSameApp(other, pin) && !before.some((old) => itemKey(old) === itemKey(other))
			);
			if (!pins || again) return;
			updatePins(restorePin(pins, before, pin, itemKey));
			fetchAppIcon(pin);
		};
		showToast(t("wire3c.dock.unpinned", { name: app.name }), undo, t("notch.clipboard.undo"), 5000);
	};

	/** What Bloom did to each window, while it is open. */
	const windowLooks = useRef(new Map<number, { top?: boolean; opacity?: number }>());
	const rememberLook = (hwnd: number, look: { top?: boolean; opacity?: number }) =>
		windowLooks.current.set(hwnd, { ...windowLooks.current.get(hwnd), ...look });
	const keepOnTop = async (hwnd: number, wanted: boolean) => {
		try {
			let top = await invoke<boolean>("toggle_always_on_top", { hwnd });
			// It was like that without Bloom knowing: back to it.
			if (top !== wanted) top = await invoke<boolean>("toggle_always_on_top", { hwnd });
			rememberLook(hwnd, { top });
		} catch (error) {
			showActionError(error);
		}
	};
	const fadeWindow = (hwnd: number, percent: number) => {
		invoke("set_window_opacity", { hwnd, percent })
			.then(() => rememberLook(hwnd, { opacity: percent }))
			.catch(showActionError);
	};
	const snapWindow = (hwnd: number, preset: SnapPreset) => {
		invoke("snap_window", { hwnd, preset }).catch(showActionError);
	};

	const toggleDesktop = () => {
		invoke("toggle_desktop").catch(showActionError);
	};

	/** Saves a setting; this window already shows it. */
	const saveSetting = (key: string, value: string) => {
		localStorage.setItem(key, value);
		invoke("save_setting", { key, value }).catch(showActionError);
	};

	const saveHiddenBackgroundPaths = (paths: string[]) => {
		const normalized = parseHiddenBackgroundPaths(paths);
		setHiddenBackgroundPaths(normalized);
		saveSetting("bloom-dock-hidden-background-paths", JSON.stringify(normalized));
	};

	const toggleHiddenBackground = (app: AppInfo) => {
		const path = app.path.toLowerCase();
		saveHiddenBackgroundPaths(
			hiddenBackgroundPaths.includes(path)
				? hiddenBackgroundPaths.filter((candidate) => candidate !== path)
				: [...hiddenBackgroundPaths, path]
		);
	};

	const popupRef = useRef<HTMLDivElement>(null);
	const trayPopupRef = useRef<HTMLDivElement>(null);

	const showToast = (
		text: string,
		action?: () => void,
		label?: string,
		// With a button it stays long enough to be reached.
		ms = action ? 8000 : 5000
	) => {
		if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
		setToast({ text, action, label });
		toastTimerRef.current = setTimeout(() => setToast(null), ms);
	};

	// Backend errors are English: log them, say what their code means. `localized`
	// marks a message already translated by the caller.
	const showActionError = (error: unknown, localized = false) => {
		if (!localized && error) console.error(error);
		showToast(localized && typeof error === "string" ? error : errorMessage(error));
	};

	/** Opening failed: a pin whose program is gone offers to leave the Dock. */
	const showOpenError = (app: AppInfo, error: unknown) => {
		if (errorCode(error) !== "ERR_NOT_FOUND" || !app.is_pinned || app.path === "start")
			return showActionError(error);
		showToast(errorMessage(error), () => {
			setToast(null);
			void togglePin(app);
		});
	};

	// An app can register several tray icons (NVIDIA Settings and its GPU
	// status, for example). Try them in order until one resolves; stale
	// registry entries reject without changing the app's state.
	const activateTrayApp = async (trayIds: string[]) => {
		let lastError: unknown = null;
		for (const trayId of trayIds) {
			try {
				await invoke("activate_tray_icon", { trayId });
				return;
			} catch (error) {
				lastError = error;
			}
		}
		if (lastError) throw lastError;
	};

	const openTrayMenu = async (trayIds: string | string[]) => {
		const ids = Array.isArray(trayIds) ? trayIds : [trayIds];
		setNativeMenuOpen(true);
		closePopup();
		closeMenu();
		setPreviewData(null);
		let lastError: unknown = null;
		try {
			// DOCK_RECT can still include the preview's padded hit area until
			// the next render. Publish the actual bar before placing its menu.
			const bar = dockRef.current?.getBoundingClientRect();
			if (bar) {
				await invoke("update_dock_rect", {
					rect: {
						x: Math.round(bar.x),
						y: Math.round(bar.y),
						width: Math.round(bar.width),
						height: Math.round(bar.height)
					},
					scale: window.devicePixelRatio
				});
			}
			for (const trayId of ids) {
				try {
					await invoke("show_tray_context_menu", { trayId });
					return;
				} catch (error) {
					lastError = error;
				}
			}
			showActionError(lastError);
		} catch (error) {
			showActionError(error);
		} finally {
			setNativeMenuOpen(false);
		}
	};

	/** The first of these windows that stopped answering, if any. */
	const hungWindow = (hwnds: number[]) =>
		hwnds.length
			? invoke<number | null>("hung_window", { hwnds }).catch(() => null)
			: Promise.resolve(null);

	const endProgram = (hwnd: number) => {
		invoke("end_hung_program", { hwnd }).catch(async (error) => {
			// It came back meanwhile: nothing was ended.
			if (await hungWindow([hwnd])) showActionError(error);
			else showActionError(t("dock.toast.respondingAgain"), true);
		});
	};

	/** Where something opens over the bar: centered on its icon, clear of the bar
	 * and of what the lens lifts over it. */
	const anchorOver = (icon: Element): PopupAnchor => {
		const box = icon.getBoundingClientRect();
		const bar = dockRef.current?.getBoundingClientRect() ?? box;
		const gap = 10 + lensOver;
		return {
			x:
				side === "left"
					? bar.right + gap
					: side === "right"
						? bar.left - gap
						: box.left + box.width / 2,
			bottom: window.innerHeight - bar.top + gap,
			y: box.top + box.height / 2
		};
	};
	const viewport = { width: viewportWidth, height: viewportHeight };
	/** The same, for what says where it is by its corner. */
	const popupBox = (at: PopupAnchor, width: number, height: number) =>
		popupPlace(at, side, { width, height }, viewport);

	/** Opens a menu over its icon; the bar's own, over the pointer. */
	const openMenu = (e: React.MouseEvent<HTMLElement>, key: string, target: MenuTarget) => {
		e.stopPropagation();
		e.preventDefault();
		const anchor = anchorOver(e.currentTarget);
		if (target.kind === "dock") {
			if (upright) anchor.y = e.clientY;
			else anchor.x = e.clientX;
		}
		const opened: Over = { kind: "menu", key, target, ...anchor };
		setOver(opened);
		if (target.kind !== "app") return;
		// Whatever arrives later is for this opening of the menu only.
		const add = (extra: { hung?: number; jumps?: JumpListData }) =>
			setOver((now) =>
				now?.kind === "menu" && now.target === target ? { ...now, ...extra } : now
			);
		const { app } = target;
		void hungWindow(windowsOf(app)).then((hung) => {
			if (hung) add({ hung });
		});
		if (jumpList && app.path !== "start" && app.path !== "bloom-settings") {
			invoke<JumpListData>("get_jump_list", {
				appId: isIdentifier(app.path) ? app.path : null,
				exePath: fileOfApp(app) ?? app.path
			})
				.then((jumps) => add({ jumps }))
				.catch(() => {});
		}
	};

	const openExtraInExplorer = (extra: DockExtra) => {
		invoke("open_dock_extra", { kind: extra.kind, path: extra.path }).catch(showActionError);
	};

	/** With the folder stack on, folders open a stack of their newest files; Ctrl+click goes to Explorer. */
	const opensStack = (extra: DockExtra) =>
		dockFolderStack && (extra.kind === "folder" || extra.kind === "custom");
	const handleExtraClick = (extra: DockExtra, e: React.MouseEvent<HTMLElement>) => {
		if (!opensStack(extra) || e.ctrlKey) {
			openExtraInExplorer(extra);
			return;
		}
		if (over?.kind === "folder" && over.key === extra.id) return closeMenu();
		setOver({ kind: "folder", key: extra.id, extra, ...anchorOver(e.currentTarget) });
	};

	/** The program behind a group's path: a Store app's id doesn't say its name. */
	const findGroupApp = (path: string) =>
		[...pinnedApps, ...activeApps, ...installedApps].find(
			(a) => a.path.toLowerCase() === path.toLowerCase()
		);

	const groupAppIcon = (path: string) =>
		customIcons[path] ||
		iconsRef.current[path] ||
		findGroupApp(path)?.icon ||
		(path === "bloom-settings" ? "/bloom-settings-sliders.png" : undefined);

	const groupAppName = (group: DockGroup, path: string) =>
		(findGroupApp(path) ?? group.pins?.find((pin) => pin.path === path))?.name ??
		(path.split(/[\\/]/).pop() ?? "").replace(/\.[^.]*$/, "");

	// Opens every app in the group; one toast lists the ones that failed.
	const openGroup = async (group: DockGroup) => {
		closeMenu();
		// Right after the start the list is not here yet.
		const installed = installedApps.length
			? installedApps
			: await invoke<AppInfo[]>("get_installed_apps").catch(() => [] as AppInfo[]);
		const appOf = (path: string) =>
			findGroupApp(path) ?? installed.find((a) => a.path.toLowerCase() === path.toLowerCase());
		const failed = await openGroupApps(group.apps, async (path) => {
			// Already running: focus/restore it like a click on its icon, but never
			// minimize it (toggle: false). A rejection marks the app as failed.
			const app = appOf(path);
			const running = activeApps.find(
				(a) => a.path.toLowerCase() === path.toLowerCase() || (app && isSameApp(app, a))
			);
			if (running) {
				if (running.is_background && running.tray_ids?.length) {
					return activateTrayApp(running.tray_ids);
				}
				if (running.all_hwnds && running.all_hwnds.length > 1) {
					return invoke("focus_app_windows", {
						hwnds: running.all_hwnds.map(([hwnd]) => hwnd),
						toggle: false
					});
				}
				if (running.hwnd) return invoke("focus_window", { hwnd: running.hwnd, toggle: false });
				return invoke("open_app", { appName: running.path });
			}
			return invoke("open_app", { appName: path });
		});
		if (failed.length === 0) return;
		const names = failed.map((path) => appOf(path)?.name ?? path.split(/[\\/]/).pop() ?? path);
		showActionError(t("ui.dock.groupAppMissing", { name: names.join(", ") }), true);
	};

	const saveGroups = (next: string) => {
		setDockGroups(parseGroups(next));
		saveSetting("bloom-dock-groups", next);
	};
	const updateGroup = (group: DockGroup) =>
		saveGroups(updateGroupRaw(localStorage.getItem("bloom-dock-groups"), group));

	const removeGroup = (group: DockGroup) => {
		// The icons that were dragged in go back first: nothing gets lost halfway.
		if (group.pins) insertPins(group.pins);
		saveGroups(removeGroupRaw(localStorage.getItem("bloom-dock-groups"), group.id));
	};

	/** Puts a pinned icon in a group, or makes one with the icon it was dropped on. */
	const groupPin = (app: AppInfo, onto: string) => {
		const pins = pinsRef.current;
		const dragged = pins?.find((pin) => itemKey(pin) === itemKey(app));
		if (!pins || !dragged) return;
		const group = dockGroups.find((g) => `group:${g.id}` === onto);
		const under = pins.find((pin) => itemKey(pin) === onto);
		if (group) {
			const next = addPins(group, [dragged]);
			if (!next) return showActionError(t("ui.dock.groupFull"), true);
			updateGroup(next);
		} else if (under) {
			const id = `group-${Date.now().toString(36)}`;
			const empty = { id, name: t("ui.dock.newFolder"), apps: [], folder: true };
			saveGroups(
				addGroupRaw(localStorage.getItem("bloom-dock-groups"), addPins(empty, [under, dragged])!)
			);
		} else return;
		updatePins(pins.filter((pin) => pin !== dragged && pin !== under));
	};

	const handleGroupClick = (group: DockGroup, e: React.MouseEvent<HTMLElement>) => {
		if (!group.folder) return void openGroup(group);
		const key = `group:${group.id}`;
		if (over?.kind === "group" && over.key === key) return closeMenu();
		setOver({ kind: "group", key, id: group.id, ...anchorOver(e.currentTarget) });
	};

	const changeFlower = (app: AppInfo, choice: FlowerChoice) => {
		const next = withFlower(flowers, programKey(app.name), choice);
		setFlowers(next);
		saveSetting(FLOWERS_KEY, JSON.stringify(next));
		// An image of the user's would cover it.
		if (imageOf(app).custom) void handleRemoveCustomIcon(app);
	};

	const emptyRecycleBin = () => {
		invoke("empty_recycle_bin")
			.catch(showActionError)
			.finally(() => setDockExtrasRevision((r) => r + 1));
	};

	const removeExtraFromDock = (extra: DockExtra) => {
		const key = "bloom-dock-extras-custom-folders";
		saveSetting(key, removeCustomFolder(localStorage.getItem(key), extra.path));
	};

	// Settings > Dock > Drives shows it again.
	const hideDriveFromDock = (extra: DockExtra) => {
		const letter = driveLetter(extra);
		const key = "bloom-dock-extras-hidden-drives";
		if (letter) saveSetting(key, hideDrive(localStorage.getItem(key), letter));
	};

	const openTaskView = () => {
		invoke("open_system_action", { action: "task-view" }).catch(showActionError);
	};

	// Like the taskbar's "Hide Task View button"; Settings turns it back on.
	const hideTaskView = () => {
		setDockTaskView(false);
		saveSetting("bloom-dock-task-view", "false");
	};

	/** What the image the user gives a program is kept by. */
	const iconKeyOf = (app: AppInfo) =>
		isBrowserHost(app.path) ? `${app.path}:${app.name.toLowerCase()}` : app.path;
	const pickIconFile = (iconKey: string) => {
		iconPickerTargetRef.current = iconKey;
		setTimeout(() => document.getElementById("icon-file-input")?.click(), 50);
	};

	// Every window of the item, like the taskbar's "Close all windows".
	const closeWindows = async (hwnds: number[]) => {
		try {
			if (hwnds.length === 1) await invoke("close_single_window", { hwnd: hwnds[0] });
			else await Promise.all(hwnds.map((hwnd) => invoke("close_window", { hwnd })));
		} catch (error) {
			showActionError(error);
		}
	};

	const menuLabel = (target: MenuTarget) =>
		target.kind === "app"
			? target.app.path === "start"
				? t("dock.tooltip.start")
				: target.app.name
			: target.kind === "extra"
				? dockExtraDisplayName(target.extra)
				: target.kind === "group"
					? target.group.name
					: target.kind === "task-view"
						? t("ui.dock.taskView")
						: t("dock.menu.bloomOptions");

	/** The rows of a menu, in groups: Bloom's own first, and what is used most at
	 * the bottom, next to the icon. */
	const menuGroups = ({
		target,
		hung,
		jumps,
		...place
	}: Extract<Over, { kind: "menu" }>): DockMenuItem[][] => {
		const system = (rows: [string, string, LucideIcon][]) =>
			rows.map(([action, label, icon]) => ({
				id: action,
				label,
				icon,
				run: () => invoke("open_system_action", { action }).catch(showActionError)
			}));
		const bloom: DockMenuItem[] = [
			{ id: "add", label: t("dock.menu.addApp"), icon: Plus, run: () => setShowAddPopup(true) },
			{
				id: "bloom",
				label: t("dock.menu.bloomOptions"),
				icon: Flower,
				items: [
					[
						{
							id: "settings",
							label: t("dock.options.openSettings"),
							icon: Settings,
							run: () => invoke("open_settings_window")
						},
						{
							id: "restart",
							label: t("dock.options.restart"),
							icon: RotateCw,
							run: () => invoke("restart_bloom")
						},
						{
							id: "clear-icons",
							label: t("dock.options.clearIconCache"),
							icon: BrushCleaning,
							run: handleClearIconCache
						},
						...(hiddenBackgroundPaths.length > 0
							? [
									{
										id: "show-hidden",
										label: t("dock.options.showHiddenBackground"),
										icon: Eye,
										run: () => saveHiddenBackgroundPaths([])
									}
								]
							: [])
					],
					[
						{
							id: "quit",
							label: t("dock.options.quit"),
							icon: Power,
							danger: true,
							run: () => invoke("quit_bloom")
						}
					]
				]
			}
		];

		if (target.kind === "dock")
			return [
				bloom,
				system([
					["taskbar-settings", t("ui.dock.taskbarSettings"), PanelBottom],
					["task-manager", t("ui.dock.taskManager"), Activity]
				])
			];
		if (target.kind === "task-view")
			return [
				[
					{
						id: "hide",
						label: t("ui.dock.hideTaskView"),
						icon: EyeOff,
						run: hideTaskView
					}
				],
				[{ id: "open", label: t("ui.dock.openTaskView"), icon: Layers, run: openTaskView }]
			];
		/** A line of the user's after an icon. */
		const separatorRow = (id: string): DockMenuItem => {
			const on = separators.includes(id);
			return {
				id: "separator",
				label: t(on ? "dock5d.separator.remove" : "dock5d.separator.add"),
				icon: SeparatorVertical,
				run: () => {
					const next = on ? separators.filter((other) => other !== id) : [...separators, id];
					setSeparatorsText(JSON.stringify(next));
					saveSetting("bloom-dock-separators", JSON.stringify(next));
				}
			};
		};
		if (target.kind === "group") {
			const { group } = target;
			return [
				[
					separatorRow(`group:${group.id}`),
					{
						id: "remove",
						label: t("ui.dock.removeGroup"),
						icon: Trash2,
						danger: true,
						run: () => removeGroup(group)
					}
				],
				[
					{
						id: "folder",
						label: t(group.folder ? "ui.dock.groupAtOnce" : "ui.dock.groupAsFolder"),
						icon: group.folder ? AppWindow : FolderOpen,
						run: () => updateGroup({ ...group, folder: !group.folder })
					},
					{
						id: "open",
						label: t("ui.dock.openAll"),
						icon: LayoutGrid,
						run: () => void openGroup(group)
					}
				]
			];
		}
		if (target.kind === "extra") {
			const { extra } = target;
			const remove = { id: "remove", label: t("ui.dock.removeFromDock"), icon: PinOff };
			return [
				extra.kind === "drive"
					? [{ ...remove, run: () => hideDriveFromDock(extra) }]
					: extra.kind === "custom"
						? [{ ...remove, run: () => removeExtraFromDock(extra) }]
						: [],
				extra.kind === "recycle-bin"
					? [
							{
								id: "empty",
								label: t("ui.dock.emptyRecycleBin"),
								icon: Trash2,
								danger: true,
								run: emptyRecycleBin
							}
						]
					: [],
				[
					...(extra.kind === "drive" && extra.removable
						? [
								{
									id: "eject",
									label: t("ui.dock.eject"),
									icon: Eject,
									run: () => invoke("eject_dock_extra", { path: extra.path }).catch(showActionError)
								}
							]
						: []),
					{
						id: "open",
						label: t("ui.dock.open"),
						icon: extra.kind === "drive" ? HardDrive : FolderOpen,
						hint: opensStack(extra) ? t("dock.menu.ctrlClick") : undefined,
						run: () => openExtraInExplorer(extra)
					}
				]
			];
		}

		// As it is now: its windows can change while the menu is open.
		const app = shownItem(place.key) ?? target.app;
		const power = (id: string, icon: LucideIcon, confirm = true): DockMenuItem => ({
			id,
			label: t(`notch.search.actions.${id}.label`),
			icon,
			danger: confirm,
			confirm: confirm ? t("dock.menu.powerConfirm") : undefined,
			run: () => invoke("power_action", { action: id }).catch(showActionError)
		});
		if (app.path === "start")
			return [
				bloom,
				system([
					["installed-apps", t("ui.dock.installedApps"), Package],
					["power-options", t("ui.dock.powerOptions"), BatteryCharging],
					["device-manager", t("ui.dock.deviceManager"), Cpu],
					["network-connections", t("ui.dock.networkConnections"), Network],
					["disk-management", t("ui.dock.diskManagement"), HardDrive],
					["computer-management", t("ui.dock.computerManagement"), MonitorCog]
				]),
				system([
					["task-manager", t("ui.dock.taskManager"), Activity],
					["settings", t("ui.dock.windowsSettings"), Settings]
				]),
				[
					{
						id: "power",
						label: t("dock.menu.power"),
						icon: Power,
						items: [
							[
								{
									id: "lock",
									label: t("notch.search.actions.lock.label"),
									icon: Lock,
									run: () => invoke("lock_windows").catch(showActionError)
								},
								power("sleep", Moon, false)
							],
							[power("signOut", LogOut), power("restart", RotateCw), power("shutDown", Power)]
						]
					},
					{
						id: "desktop",
						label: t("dock.menu.showDesktop"),
						icon: Monitor,
						run: toggleDesktop
					}
				]
			];

		const iconKey = iconKeyOf(app);
		const trayIds = app.tray_ids ?? [];
		const hwnds = windowsOf(app);
		const hidden = hiddenBackgroundPaths.includes(app.path.toLowerCase());
		const file = fileOfApp(app);
		const { recent, tasks } = jumpRows(jumps);
		const jumpGroup = (
			id: string,
			title: string,
			icon: LucideIcon,
			items: typeof recent
		): DockMenuItem[] =>
			items.map((item, index) => ({
				id: `${id}-${index}`,
				title: index ? undefined : title,
				label: item.title,
				icon,
				run: () =>
					invoke("launch_jump_list_item", {
						path: item.path,
						args: item.args,
						workingDir: item.working_dir
					}).catch(showActionError)
			}));
		// The window in front, or its first one: the title says which if there are several.
		const front = hwnds.includes(frontWindow) ? frontWindow : hwnds[0];
		const look = windowLooks.current.get(front);
		const sound = sounds[place.key];
		// Windows' own desktop and Bloom are not theirs to end.
		const canEnd = !/(^|[\\/])(explorer|bloom)(\.exe)?$|^com\.sehaz\.bloom$|^bloom-settings$/i.test(
			app.path
		);
		return [
			hung && hwnds.includes(hung)
				? [
						{
							id: "end",
							title: t("dock.menu.notResponding"),
							label: t("dock.menu.endProgram"),
							confirm: t("dock.menu.endProgramConfirm"),
							icon: OctagonX,
							danger: true,
							run: () => endProgram(hung)
						}
					]
				: [],
			bloom,
			jumpGroup("recent", t("dock.jumpList.recent"), File, recent),
			jumpGroup("task", t("dock.jumpList.actions"), Zap, tasks),
			[
				...(app.is_pinned && customIcons[iconKey]
					? [
							{
								id: "reset-icon",
								label: t("dock.menu.resetIcon"),
								icon: Undo2,
								run: () => void handleRemoveCustomIcon(app)
							}
						]
					: []),
				...(app.is_pinned
					? [
							{
								id: "change-icon",
								label: t("dock.menu.changeIcon"),
								icon: ImagePlus,
								run: () => pickIconFile(iconKey)
							}
						]
					: []),
				...(canBeFlower(app)
					? [
							{
								id: "change-flower",
								label: t("dock.menu.changeFlower"),
								icon: Flower2,
								run: () => {
									// It offers the real icon too.
									void fetchIcon(app.path, app.name, app.is_pinned ? undefined : app.hwnd, true);
									setOver({ ...place, kind: "flower", app });
								}
							}
						]
					: []),
				...(!app.is_pinned && app.is_running && !dockShowHiddenIcons && trayIds.length
					? [
							{
								id: "background",
								label: hidden ? t("dock.menu.showInBackground") : t("dock.menu.hideInBackground"),
								icon: hidden ? Eye : EyeOff,
								run: () => toggleHiddenBackground(app)
							}
						]
					: []),
				separatorRow(itemKey(app)),
				{
					id: "pin",
					label: app.is_pinned ? t("dock.menu.unpin") : t("dock.menu.pin"),
					icon: app.is_pinned ? PinOff : Pin,
					run: () => void togglePin(app)
				}
			],
			[
				...trayIds.map((id, index) => ({
					id: `tray-${id}`,
					label:
						trayIds.length > 1
							? t("ui.dock.trayMenuValue1", { value1: index + 1 })
							: t("ui.dock.appTrayMenu"),
					icon: SquareMenu,
					run: () => void openTrayMenu(id)
				})),
				...(app.is_running
					? [
							{
								id: "new",
								label: t("dock.menu.openNewInstance"),
								icon: AppWindow,
								hint: middleClick === "new" ? t("dock.menu.middleClick") : undefined,
								run: () => void handleNewInstance(app)
							}
						]
					: []),
				...(file
					? [
							{
								id: "admin",
								label: t("dock.menu.runAsAdmin"),
								icon: ShieldCheck,
								hint: t("dock.menu.ctrlShiftClick"),
								run: () => runAsAdmin(app)
							},
							{
								id: "location",
								label: t("dock.menu.openLocation"),
								icon: FolderOpen,
								run: () => invoke("reveal_path", { path: file }).catch(showActionError)
							}
						]
					: [])
			],
			sound
				? [
						{
							id: "sound",
							label: sound.muted ? t("overlay.volume.unmute") : t("overlay.volume.mute"),
							icon: sound.muted ? Volume2 : VolumeX,
							run: () => toggleSound(app)
						}
					]
				: [],
			front && !hung && !app.is_background && !isBloomItself(app) && app.path !== "bloom-settings"
				? [
						{
							id: "on-top",
							title:
								hwnds.length > 1 ? app.all_hwnds?.find(([hwnd]) => hwnd === front)?.[1] : undefined,
							label: t("wire3c.dock.alwaysOnTop"),
							icon: ArrowUpToLine,
							checked: !!look?.top,
							run: () => void keepOnTop(front, !look?.top)
						},
						{
							id: "opacity",
							label: t("settings.plus.look.opacity"),
							icon: Blend,
							items: [
								[100, 85, 70].map((percent) => ({
									id: `opacity-${percent}`,
									label: t("wire3c.dock.percent", { percent }),
									icon: Blend,
									checked: (look?.opacity ?? 100) === percent,
									run: () => fadeWindow(front, percent)
								}))
							]
						}
					]
				: [],
			app.is_running && !app.is_background && hwnds.length > 0
				? [
						...(canEnd && !hung
							? [
									{
										id: "end-task",
										label: t("dock.menu.endTask"),
										confirm: t("dock.menu.endProgramConfirm"),
										icon: OctagonX,
										danger: true,
										run: () => invoke("terminate_app_windows", { hwnds }).catch(showActionError)
									}
								]
							: []),
						{
							id: "close",
							label: tCount("dock.menu.closeWindows", hwnds.length),
							icon: X,
							danger: true,
							hint:
								middleClick === "close" && hwnds.length === 1
									? t("dock.menu.middleClick")
									: undefined,
							run: () => void closeWindows(hwnds)
						}
					]
				: []
		];
	};

	const closeMenu = () => setOver(null);

	const closePopup = () => {
		setShowAddPopup(false);
		setShowTrayPopup(false);
		setTrayTooltip(null);
	};

	// A press outside the dock while a menu or the Add App popup is open. The
	// click itself goes to whatever is under it (the window region keeps the
	// dock out of the way), so the backend's mouse hook reports it instead.
	useEffect(() => {
		const unlisten = listen("dock-dismiss-menu", () => {
			closeMenu();
			closePopup();
			setKeyboard(false);
		});
		return () => {
			unlisten.then((f) => f());
		};
	}, []);

	// The tallest the expanded bar has been, which sets the region's bottom band.
	const dockBandRef = useRef({ side, depth: 0 });
	const sendDockRegion = useMemo(
		() =>
			createRegionSender((rects) => {
				invoke("set_window_region", { rects, scale: window.devicePixelRatio }).catch(() => {});
			}),
		[]
	);

	useEffect(() => sendDockRegion.dispose, [sendDockRegion]);

	// Clip the dock window to what it draws (see window_region.rs). The bar
	// gets a full-width band along the bottom, as tall as the expanded bar plus
	// room for the icons' lift and tooltips above it, so its reveal and width
	// animations are never clipped; the click-through switching still keeps
	// the band clear unless the cursor is at the dock. The floating parts are
	// measured, padded for their shadows. While an icon is dragged the whole
	// window is included so the dragged icon isn't clipped.
	sendRegionRef.current = () => {
		const bar = dockRef.current?.getBoundingClientRect();
		if (dockBandRef.current.side !== side) dockBandRef.current = { side, depth: 0 };
		const deepest = dockBandRef.current;
		if (bar && isExpanded && !isHidden && isVisible) {
			deepest.depth = Math.max(deepest.depth, upright ? bar.width : bar.height);
		}
		// At a side the names go beside the icons, up to 240px long.
		const band = (deepest.depth || 72) + (upright ? 272 : 64) + lensOver + margin;
		const room = { width: window.innerWidth, height: window.innerHeight };
		// What moves out of its capsule needs all of the row.
		const loose =
			barMoving.current ||
			isDragging ||
			runningDragRef.current ||
			externalDragRef.current !== null ||
			(lensOn && (isDockHovered || !!over));
		const capsules = split && !loose ? capsulesAtRest() : [];
		const wanted: RegionRect[] = glass
			? barRegion()
			: capsules.length
				? capsuleRegion(capsules, side, room, band, 24)
				: [barBox(room, side, upright ? room.height : room.width, band)];
		if (isDragging) {
			wanted.push({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
		}
		const floating: [string, number][] = [
			[".dock-preview", 40],
			[".context-menu", 34],
			[".menu-flyout", 34],
			[".folder-stack", 34],
			[".flower-picker", 34],
			[".add-app-popup", 34],
			[".workspace-picker", 34],
			[".dock-toast", 20],
			[".tray-icon-tooltip", 8]
		];
		if (glass) floating.push([".dock .tooltip", 0]);
		wanted.push(
			// The glass would show around them, where their shadow is.
			...measureElements(floating.map(([selector, pad]) => [selector, glass ? 0 : pad]))
		);
		sendDockRegion(wanted, capsules.length > 0);
	};
	/** Where each capsule of the row rests, whatever the lens does to it. */
	const capsulesAtRest = (): RegionRect[] => {
		const bar = restingBar.current;
		const segments = dockRef.current?.querySelectorAll<HTMLElement>(".dock-segment");
		if (!bar || !segments) return [];
		return Array.from(segments, ({ offsetLeft, offsetTop, offsetWidth, offsetHeight }) => ({
			x: bar.x + offsetLeft,
			y: bar.y + offsetTop,
			width: offsetWidth,
			height: offsetHeight
		})).sort((a, b) => a.x - b.x);
	};
	/** With glass the window ends where the bar does. */
	const barRegion = (): RegionRect[] => {
		const bar = restingBar.current;
		const boxes = split ? capsulesAtRest() : bar ? [bar] : [];
		return boxes.map((box) => growBar(box, side, lensLift));
	};
	useEffect(() => sendRegionRef.current());
	// The name of an icon does not draw the Dock again.
	useHoverEffect(() => {
		if (!glass) return;
		const frame = requestAnimationFrame(() => sendRegionRef.current());
		return () => cancelAnimationFrame(frame);
	}, [glass]);

	// Reports the native menu/popup hit rectangle, where it will rest. In CSS
	// pixels: Rust applies the webview DPR (#418), covering text scaling and
	// fractional displays.
	const reportMenuRect = useCallback(() => {
		let open = false;
		let rect = null;

		if (over && overRect) {
			rect = overRect;
			open = true;
		} else if (popupOpen) {
			const popup = showTrayPopup ? trayPopupRef.current : popupRef.current;
			if (popup) {
				rect = layoutRect(popup);
				open = true;
			}
		}

		invoke("set_menu_open", { open, rect, scale: window.devicePixelRatio }).catch(() => {});
	}, [over, overRect, popupOpen, showTrayPopup]);

	useEffect(() => {
		reportMenuRect();
	}, [reportMenuRect, pinnedApps, activeApps, trayApps, popupAt, viewportWidth, viewportHeight]);

	// The dock is WS_EX_NOACTIVATE so it never steals focus from the user's app,
	// which leaves its menus and popups without a keyboard. While one is open the
	// dock is made activatable; then it goes back to no-activate and the window
	// that had focus gets it again. `focus` runs after the activation: Windows only
	// delivers keys once the window is foreground. The request counter is shared,
	// so opening one of them cancels the hand-back of the one it replaces.
	const keyboardRequest = useRef(0);
	const borrowKeyboard = (focus: () => void) => {
		const request = ++keyboardRequest.current;
		invoke("set_dock_keyboard_focus", { active: true })
			.then(() => {
				if (keyboardRequest.current === request) focus();
			})
			.catch(() => {});
		return () => {
			// StrictMode mounts effects twice; defer deactivation so a second
			// mount cancels it before it hands focus back.
			setTimeout(() => {
				if (keyboardRequest.current === request) {
					invoke("set_dock_keyboard_focus", { active: false }).catch(() => {});
				}
			}, 0);
		};
	};

	useEffect(() => {
		if (showAddPopup)
			return borrowKeyboard(() =>
				popupRef.current?.querySelector<HTMLInputElement>(".popup-search-input")?.focus()
			);
	}, [showAddPopup]);

	const dockItems = useMemo(() => {
		const runningMap = new Map();
		activeApps.forEach((a) => {
			const id = appIdentity(a.path, a.executable, a.name);
			if (!runningMap.has(id)) runningMap.set(id, a);
		});

		const matchedRunningKeys = new Set<string>();

		// A window that is exactly another pin's is not up for the looser matches.
		const pinKeys = new Set(pinnedApps.map(itemKey));
		const looseApps = activeApps.filter((a) => !pinKeys.has(itemKey(a)));

		const findRunningApp = (p: AppInfo) => {
			// 1. Try exact match by identity
			const id = appIdentity(p.path, p.executable, p.name);
			let running = runningMap.get(id);
			if (running) {
				matchedRunningKeys.add(appIdentity(running.path, running.executable, running.name));
				return running;
			}

			// 2. Try match by path (without executable)
			const pathId = appIdentity(p.path);
			running = runningMap.get(pathId);
			if (running) {
				matchedRunningKeys.add(appIdentity(running.path, running.executable, running.name));
				return running;
			}

			// A web app pinned by its id is running only as a window with its name.
			if (isWebAppId(p.path)) {
				const found = looseApps.find(
					(a) => !matchedRunningKeys.has(itemKey(a)) && isSameWebApp(p, a)
				);
				if (found) matchedRunningKeys.add(itemKey(found));
				return found;
			}

			// 3. Try fallback match by executable name if defined
			if (p.executable) {
				const targetExe = p.executable.toLowerCase();
				const found = looseApps.find(
					(a) =>
						!isIdentifier(a.path) &&
						a.executable?.toLowerCase() === targetExe &&
						canMatchByProgram(p, a)
				);
				if (found) {
					matchedRunningKeys.add(appIdentity(found.path, found.executable, found.name));
					return found;
				}
			}

			// 4. Try fallback match by path's file name (e.g., if path is "msedge" and running app's executable is "msedge.exe")
			const pinFilename = p.path.split("/").pop()?.split("\\").pop()?.toLowerCase() || "";
			if (pinFilename) {
				const found = looseApps.find((a) => {
					if (isIdentifier(a.path) || !canMatchByProgram(p, a)) return false;
					const runExe =
						a.executable?.toLowerCase() ||
						a.path.split("/").pop()?.split("\\").pop()?.toLowerCase() ||
						"";
					return (
						runExe === pinFilename ||
						runExe === `${pinFilename}.exe` ||
						`${runExe}.exe` === pinFilename
					);
				});
				if (found) {
					matchedRunningKeys.add(appIdentity(found.path, found.executable, found.name));
					return found;
				}
			}

			// A pinned shell id and a visible window can have different paths
			// (for example com.sehaz.bloom and bloom.exe). Match both visible
			// and background apps so the window cannot become a second dock item.
			const equivalent = looseApps.find(
				(app) => !matchedRunningKeys.has(itemKey(app)) && isSameApp(p, app)
			);
			if (equivalent) {
				matchedRunningKeys.add(itemKey(equivalent));
				return equivalent;
			}
			return undefined;
		};

		const pinned: WindowedApp[] = [
			{
				name: "Start",
				path: "start",
				icon: null,
				is_running: false,
				is_pinned: true,
				hwnd: undefined,
				all_hwnds: undefined,
				executable: undefined
			},
			...pinnedApps.map((p) => {
				const running = findRunningApp(p);
				// A web app keeps its own icon: its window's identity is the
				// browser's, which would mix the two up.
				const liveIcon = running && !isWebAppId(p.path) ? running : undefined;
				return {
					...p,
					// Saved with the name it had in the language of that day.
					name: p.path === "bloom-settings" ? t("settings.title") : p.name,
					is_running: !!running,
					icon_path: liveIcon?.path,
					icon_name: liveIcon?.name,
					hwnd: running?.hwnd,
					all_hwnds: running?.all_hwnds,
					minimized_hwnds: running?.minimized_hwnds,
					tray_ids: running?.tray_ids,
					is_background: running?.is_background
				};
			})
		];

		const hiddenBackground = new Set(hiddenBackgroundPaths);
		const unpinned = activeOrder
			.map((id) => activeApps.find((a) => appIdentity(a.path, a.executable, a.name) === id))
			.filter(
				(a): a is WindowedApp =>
					!!a &&
					(dockShowBackgroundApps || !a.is_background) &&
					!matchedRunningKeys.has(itemKey(a)) &&
					!(
						a.is_background &&
						!a.is_pinned &&
						(dockShowHiddenIcons || hiddenBackground.has(a.path.toLowerCase()))
					)
			);

		return [...pinned, ...unpinned];
	}, [
		pinnedApps,
		activeApps,
		activeOrder,
		dockShowBackgroundApps,
		dockShowHiddenIcons,
		hiddenBackgroundPaths,
		locale
	]);

	/** The icons of each program: one, or one for each window. */
	const buttons = useMemo(
		() =>
			new Map(dockItems.map((app) => [itemKey(app), windowButtons(app, itemKey(app), apart)])),
		[dockItems, apart]
	);
	const shownItems = useMemo(
		() => new Map([...buttons.values()].flat().map(({ id, app }) => [id, app])),
		[buttons]
	);
	/** What the icon with this id shows now. */
	const shownItem = (id: string) => shownItems.get(id);
	const buttonsOf = (app: AppInfo) => buttons.get(itemKey(app)) ?? [];

	// Its window is up (or the icon is gone): the program is not opening any more.
	useEffect(() => {
		for (const { key } of launching) {
			const app = dockItems.find((item) => itemKey(item) === key);
			if (!app || (app.is_running && !app.is_background)) stopLaunch(key);
		}
	}, [launching, dockItems]);

	// What floats over the bar goes with the icon it opened from (its program
	// closed, its disk was unplugged) and with the bar itself.
	useEffect(() => {
		if (barGone) closePopup();
		const shown = [
			"dock",
			"task-view",
			...shownItems.keys(),
			...dockExtras.map((extra) => extra.id),
			...dockGroups.map((group) => `group:${group.id}`),
			...(showsWorkspaces ? ["workspaces"] : [])
		];
		if (over && (barGone || !shown.includes(over.key))) closeMenu();
	}, [over, barGone, shownItems, dockExtras, dockGroups, showsWorkspaces]);

	const startItem = useMemo(
		() => dockItems.find((i) => i.path === "start") as AppInfo,
		[dockItems]
	);
	const hiddenTrayApps = useMemo(
		() => selectHiddenTrayApps(trayApps, dockItems),
		[trayApps, dockItems]
	);
	const trayIds = hiddenTrayApps.flatMap((app) => app.tray_ids);
	const trayColumns = Math.min(4, Math.max(1, trayIds.length));
	const trayWidth = trayIds.length ? trayColumns * 48 + 16 : 208;

	useEffect(() => {
		if (!dockShowHiddenIcons || isDragging || over || showAddPopup) setShowTrayPopup(false);
	}, [dockShowHiddenIcons, isDragging, over, showAddPopup]);

	useEffect(() => {
		if (!showTrayPopup) return;
		for (const app of hiddenTrayApps) void fetchIcon(app.path, app.name);
	}, [showTrayPopup, hiddenTrayApps]);

	useEffect(() => {
		if (!showTrayPopup) {
			setTrayTooltip(null);
			return;
		}
		trayPopupRef.current?.focus();
		const giveKeyboardBack = borrowKeyboard(() => trayPopupRef.current?.focus());
		const keydown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			closePopup();
			trayButtonRef.current?.focus();
		};
		const mousedown = (event: MouseEvent) => {
			if (
				!trayPopupRef.current?.contains(event.target as Node) &&
				!trayButtonRef.current?.contains(event.target as Node)
			)
				closePopup();
		};
		const blur = () => closePopup();
		window.addEventListener("keydown", keydown);
		window.addEventListener("blur", blur);
		document.addEventListener("mousedown", mousedown, true);
		return () => {
			window.removeEventListener("keydown", keydown);
			window.removeEventListener("blur", blur);
			document.removeEventListener("mousedown", mousedown, true);
			giveKeyboardBack();
		};
	}, [showTrayPopup]);
	// Only a deliberate icon hover dismisses Start. Once dismissed, the session
	// belongs to the whole dock, including the gaps between icons and its popups.
	const dockPopupRequested = !!over || popupOpen || nativeMenuOpen;
	const keepShellInteraction =
		shellInteraction && (isDockHovered || !!previewData || dockPopupRequested);
	useHoverEffect((hovered) => {
		const target = hovered !== null && (!startItem || hovered !== itemKey(startItem));
		const report = (active: boolean) => {
			void invoke("set_dock_popup_active", { active }).catch(console.error);
		};
		if (dockPopupRequested || keepShellInteraction) {
			report(true);
			return;
		}
		// Cancel short pass-overs; restarting for a different icon requires a
		// fresh dwell. A brief leave grace bridges the dock-to-popup handoff.
		const timer = setTimeout(() => report(target), target ? 350 : 250);
		return () => clearTimeout(timer);
	}, [dockPopupRequested, keepShellInteraction]);
	useEffect(() => {
		let disposed = false;
		const unlisten = listen<boolean>("dock-shell-interaction", ({ payload }) => {
			if (!disposed) setShellInteraction(payload);
		});
		return () => {
			disposed = true;
			void unlisten.then((stop) => stop());
			void invoke("set_dock_popup_active", { active: false });
		};
	}, []);
	const pinnedItems = useMemo(
		() => dockItems.filter((i) => i.path !== "start" && i.is_pinned),
		[dockItems]
	);
	const unpinnedItems = useMemo(() => dockItems.filter((i) => !i.is_pinned), [dockItems]);

	/** What the title of each window told of its progress. */
	const titlesRef = useRef(new Map<number, TitleProgress>());
	const [titleProgress, setTitleProgress] = useState<Record<string, number>>({});
	const readsProgress = showsProgress && !batterySaver;
	// Unread counts and progress live in window titles ("(3) WhatsApp", "45% - file.zip"),
	// which can change without any window event, so poll while they are on show.
	useEffect(() => {
		if (!(dockBadges || readsProgress) || barGone) return;
		let stopped = false;
		const poll = async () => {
			const apps = [...shownItems].filter(([, app]) => app.is_running);
			const hwnds = apps.flatMap(([, app]) => (app.all_hwnds ?? []).map(([hwnd]) => hwnd));
			try {
				const titles = new Map(
					hwnds.length ? await invoke<[number, string][]>("get_window_titles", { hwnds }) : []
				);
				if (stopped) return;
				const next: Record<string, number> = {};
				const percents: Record<string, number> = {};
				noteTitles(titlesRef.current, readsProgress ? [...titles] : []);
				for (const [id, app] of apps) {
					const windows = app.all_hwnds ?? [];
					const count = badgeForApp(windows.flatMap(([hwnd]) => titles.get(hwnd) ?? []));
					if (count) next[id] = count;
					const moving = windows
						.map(([hwnd]) => titlesRef.current.get(hwnd))
						.find((noted) => noted?.moves);
					if (moving) percents[id] = moving.percent;
				}
				setBadgeCounts((prev) => keepSame(prev, next));
				setTitleProgress((prev) => keepSame(prev, percents));
			} catch (e) {
				console.error("Failed to read window titles:", e);
			}
		};
		void poll();
		const interval = setInterval(poll, 3000);
		return () => {
			stopped = true;
			clearInterval(interval);
		};
	}, [dockBadges, readsProgress, shownItems, barGone]);

	// Copies and downloads. Rust tells the Island, which is who lists them.
	const [transfers, setTransfers] = useState<Transfer[]>([]);
	useEffect(() => {
		if (!showsProgress) return;
		const unlisten = listen<TransferUpdate>(
			"transfer-update",
			({ payload }) =>
				setTransfers((list) => applyTransfer(list.filter(isFresh), payload, Date.now()).list),
			{ target: { kind: "AnyLabel", label: "main" } }
		);
		return () => {
			void unlisten.then((stop) => stop());
			setTransfers([]);
		};
	}, [showsProgress]);
	/** They are told every second: one that went quiet ended without saying so. */
	const isFresh = ({ at }: Transfer) => Date.now() - at < 6000;
	useEffect(() => {
		if (!transfers.length) return;
		const timer = setTimeout(() => setTransfers((list) => list.filter(isFresh)), 6100);
		return () => clearTimeout(timer);
	}, [transfers]);
	/** How far the copies and downloads of each program have got; null if it is not known. */
	const working = useMemo(() => {
		const percents = new Map<string, number | null>();
		for (const transfer of transfers) {
			const owner = transferOwner(transfer, activeApps);
			const own = owner ? windowsOf(owner) : [];
			const app = dockItems.find((item) => windowsOf(item).some((hwnd) => own.includes(hwnd)));
			if (!app) continue;
			const known = [percents.get(itemKey(app)), transfer.percent].filter((n) => n != null);
			percents.set(itemKey(app), known.length ? Math.round(Math.min(...known)) : null);
		}
		return percents;
	}, [transfers, activeApps, dockItems]);

	const runningDragRef = useRef(false);
	/** The shown pin index a running app dragged to `x` (along the bar) would be
	 * pinned at, or null while it's still outside the pinned icons. */
	const runningDropIndex = (x: number) => {
		const boxes = pinnedBoxes();
		const last = boxes[boxes.length - 1];
		if (!last || alongRow(x) > last.end + 8 * fit) return null;
		return insertionIndex(alongRow(x), pinnedCenters());
	};
	/** The stored pin index for a shown pin index; shown and stored pins share
	 * their order. */
	const storedPinIndex = (shownIndex: number) => {
		const before = pinnedItems[shownIndex];
		if (!before) return undefined;
		const index = (pinsRef.current ?? []).findIndex((app) => itemKey(app) === itemKey(before));
		return index === -1 ? undefined : index;
	};

	// Drags from other apps (see dockDrop.ts). A file held over a running
	// app's icon brings its window forward; dropped on an icon it opens with
	// that app. Apps (from Start, or program and shortcut files) are pinned
	// where they're dropped.
	const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
	const [pinInsertIndex, setPinInsertIndex] = useState<number | null>(null);
	const externalDragRef = useRef<{
		items: DraggedItem[];
		pinning: boolean;
		hoverKey: string | null;
		raiseTimer: ReturnType<typeof setTimeout> | null;
	} | null>(null);
	const dropState = {
		shownItem,
		storedPinIndex,
		insertPins,
		showActionError,
		pinnedCenters,
		alongRow,
		upright
	};
	const dropStateRef = useRef(dropState);
	dropStateRef.current = dropState;

	useEffect(() => {
		invoke("setup_dock_drop").catch(() => {});
	}, []);

	useEffect(() => {
		const keyAt = (x: number, y: number) =>
			document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-dock-key]")?.dataset.dockKey ??
			null;
		const appFor = (key: string | null) =>
			key ? dropStateRef.current.shownItem(key) : undefined;
		const pinIndexAt = ({ x, y }: { x: number; y: number }) => {
			const { upright, alongRow, pinnedCenters } = dropStateRef.current;
			return insertionIndex(upright ? y : alongRow(x), pinnedCenters());
		};
		const stopRaise = () => {
			const drag = externalDragRef.current;
			if (drag?.raiseTimer) clearTimeout(drag.raiseTimer);
			if (drag) drag.raiseTimer = null;
		};
		const finish = () => {
			stopRaise();
			externalDragRef.current = null;
			sendRegionRef.current();
			setDropTargetKey(null);
			setPinInsertIndex(null);
		};
		/** Updates the drag's target for a point in physical window pixels and
		 * returns it in CSS pixels. */
		const track = (event: DockDragEvent) => {
			const drag = externalDragRef.current;
			if (!drag || event.x === undefined || event.y === undefined) return null;
			const x = event.x / window.devicePixelRatio;
			const y = event.y / window.devicePixelRatio;
			if (drag.pinning) {
				setPinInsertIndex(pinIndexAt({ x, y }));
				return { x, y };
			}
			const key = keyAt(x, y);
			setDropTargetKey(key);
			if (key !== drag.hoverKey) {
				drag.hoverKey = key;
				stopRaise();
				const app = appFor(key);
				const hwnd = app?.all_hwnds?.[0]?.[0] ?? app?.hwnd;
				if (hwnd) {
					drag.raiseTimer = setTimeout(() => {
						invoke("raise_window_for_drag", { hwnd }).catch(() => {});
					}, DRAG_RAISE_DELAY_MS);
				}
			}
			return { x, y };
		};
		const drop = async (event: DockDragEvent) => {
			const drag = externalDragRef.current;
			const point = track(event);
			const items = event.items?.length ? event.items : (drag?.items ?? []);
			const {
				storedPinIndex: storedIndex,
				insertPins: pin,
				showActionError: fail
			} = dropStateRef.current;
			finish();
			if (!drag || !point) return;
			if (drag.pinning) {
				const stored = storedIndex(pinIndexAt(point));
				const pins = await invoke<AppInfo[]>("dock_pins_for_dropped", { items }).catch(fail);
				if (pins?.length) pin(pins, stored);
				return;
			}
			const app = appFor(keyAt(point.x, point.y));
			const files = droppedFiles(items);
			if (!app || !files.length) return;
			invoke("open_files_with_app", { appPath: app.path, files }).catch((error) => fail(error));
		};
		const unlisten = listen<DockDragEvent>("dock-drag", ({ payload }) => {
			if (payload.kind === "enter") {
				stopRaise();
				const items = payload.items ?? [];
				pinnedBoxesRef.current = null;
				externalDragRef.current = {
					items,
					pinning: isPinningDrag(items),
					hoverKey: null,
					raiseTimer: null
				};
				sendRegionRef.current();
				track(payload);
			} else if (payload.kind === "over") {
				track(payload);
			} else if (payload.kind === "leave") {
				finish();
			} else {
				void drop(payload);
			}
		});
		return () => {
			stopRaise();
			void unlisten.then((stop) => stop());
		};
	}, []);

	// Latest state for the Win+Number listener, which subscribes only once.
	useEffect(() => {
		pinnedItemsRef.current = pinnedItems;
		handleAppClickRef.current = handleAppClick;
	});

	useEffect(() => {
		// The backend claims Win+1-9 while the native taskbar is hidden and reports
		// which pinned slot was pressed; behaviour matches a click on that icon.
		const unlisten = listen<number>("dock-win-number", (event) => {
			const app = pinnedItemsRef.current[event.payload];
			if (app) handleAppClickRef.current(app);
		});
		return () => {
			unlisten.then((f) => f());
		};
	}, []);

	// Items are keyed by identity, not path: web apps running in the same
	// browser share one executable path.
	const handleReorder = (newKeys: string[]) => {
		const apps = pinsRef.current;
		if (!apps || newKeys.length !== apps.length) return;
		const reordered = newKeys.map((key) => apps.find((app) => itemKey(app) === key));
		if (
			reordered.every((app): app is AppInfo => app !== undefined) &&
			reordered.some((app, index) => app !== apps[index])
		) {
			updatePins(reordered, false);
		}
	};

	// A pinned icon being dragged: resting on the middle of another one, or on a
	// group, marks it, and dropping it then puts them together. Going past that
	// middle changes the order.
	const pinRowRef = useRef<HTMLDivElement>(null);
	const pinOnto = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null);
	const leaveOnto = () => {
		if (pinOnto.current) clearTimeout(pinOnto.current.timer);
		pinOnto.current = null;
		setDropTargetKey(null);
	};
	const movePin = (app: AppInfo, to: number) => {
		const keys = pinnedItems.map(itemKey).filter((key) => key !== itemKey(app));
		keys.splice(to, 0, itemKey(app));
		handleReorder(keys);
	};
	const pinDragAt = (app: AppInfo, x: number) => {
		// Where they rest: on screen they may still be sliding there.
		const items = Array.from(
			pinRowRef.current?.querySelectorAll<HTMLElement>("[data-dock-pinned]") ?? []
		);
		if (!items.length) return null;
		const row = pinRowRef.current!;
		const { left, top } = row.getBoundingClientRect();
		const start = upright ? top - row.offsetTop : left - row.offsetLeft;
		return pinDrag(
			items.map((item) => {
				const from = start + (upright ? item.offsetTop : item.offsetLeft);
				const width = upright ? item.offsetHeight : item.offsetWidth;
				return { left: Math.min(alongRow(from), alongRow(from + width)), width };
			}),
			pinnedItems.findIndex((pin) => itemKey(pin) === itemKey(app)),
			alongRow(x)
		);
	};
	const lift = (key: string | null) => {
		lifted.current = key !== null;
		setLiftedKey(key);
	};
	const handlePinDrag = (app: AppInfo, info: DragInfo) => {
		const up = liftsOff(lifted.current, info.offset);
		if (up) {
			// With room over it for what the Dock says.
			const y = Math.max(
				info.offset.y,
				160 - (upright ? window.innerWidth : window.innerHeight)
			);
			const icon = dockRef.current?.querySelector<HTMLElement>("[data-dragged]");
			icon?.style.setProperty("--lift", `${y}px`);
		}
		if (up !== lifted.current) {
			lift(up ? itemKey(app) : null);
			leaveOnto();
		}
		if (up) return;
		const drag = pinDragAt(app, info.x);
		if (!drag) return;
		const under = drag.onto === null ? undefined : pinnedItems[drag.onto];
		const group = Array.from(document.querySelectorAll<HTMLElement>("[data-group-id]")).find(
			(element) => {
				const [start, end] = spanOf(element);
				return alongRow(info.x) >= start && alongRow(info.x) <= end;
			}
		);
		const key = group
			? `group:${group.dataset.groupId}`
			: under && under.path.toLowerCase() !== app.path.toLowerCase()
				? itemKey(under)
				: null;
		if (key !== (pinOnto.current?.key ?? null)) {
			leaveOnto();
			if (key) pinOnto.current = { key, timer: setTimeout(() => setDropTargetKey(key), 250) };
		}
		if (!key) movePin(app, drag.to);
	};

	const settleReorder = () => {
		reorderingPins.current = false;
		const refresh = refreshAfterReorder.current;
		refreshAfterReorder.current = null;
		refresh?.();
	};
	const handleDragEnd = (app: AppInfo, info: DragInfo) => {
		if (lifted.current) {
			lift(null);
			setIsDragging(false);
			// The order it crossed on its way up was not what was wanted.
			updatePins(pinsBefore.current, false);
			if (!dragCancelled.current) unpinDragged(app);
			return settleReorder();
		}
		const onto = pinOnto.current?.key === dropTargetKey ? dropTargetKey : null;
		// Let go before the mark showed, or in one quick move: it wanted that place.
		const drag = !onto && (strayed.current || !isTremble(info)) ? pinDragAt(app, info.x) : null;
		leaveOnto();
		if (drag) movePin(app, drag.onto ?? drag.to);
		setIsDragging(false);
		const moved = drag || pinnedItems.map(itemKey).join() !== orderBefore.current;
		if (onto) groupPin(app, onto);
		else if (moved && pinsRef.current) updatePins(pinsRef.current);
		else if (!strayed.current && !held.current && isTremble(info)) void handleAppClick(app);
		settleReorder();
	};

	useEffect(() => {
		const onCancel = (e: PointerEvent) => {
			if (e.pointerId === dragPointer.current) dragCancelled.current = true;
		};
		window.addEventListener("pointercancel", onCancel);
		return () => window.removeEventListener("pointercancel", onCancel);
	}, []);
	// The Dock has no keyboard of its own, and Escape has to reach it.
	useEffect(() => {
		if (liftedKey === null) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: dragPointer.current }));
			// The button is still down: letting go of it is not a click on the icon.
			const release = new AbortController();
			const { signal } = release;
			const letGo = () => setTimeout(() => release.abort());
			window.addEventListener("click", (click) => click.stopPropagation(), {
				capture: true,
				signal
			});
			window.addEventListener("pointerup", letGo, { signal });
			window.addEventListener("pointercancel", letGo, { signal });
		};
		window.addEventListener("keydown", onKeyDown);
		const giveKeyboardBack = borrowKeyboard(() => {});
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			giveKeyboardBack();
		};
	}, [liftedKey]);

	const startPinDrag = () => {
		strayed.current = false;
		dragCancelled.current = false;
		pinsBefore.current = pinsRef.current ?? [];
		reorderingPins.current = true;
		orderBefore.current = pinnedItems.map(itemKey).join();
		setIsDragging(true);
		hoverDockItem(null);
	};

	// Dragging a running app into the pinned icons pins it there, as on the
	// taskbar (#463).
	const startRunningDrag = () => {
		strayed.current = false;
		runningDragRef.current = true;
		sendRegionRef.current();
		pinnedBoxesRef.current = null;
		lens.leave();
		hoverDockItem(null);
		quietDockNames(true);
	};
	const endRunningDrag = (app: AppInfo, info: DragInfo) => {
		const index = runningDropIndex(info.x);
		setPinInsertIndex(null);
		runningDragRef.current = false;
		sendRegionRef.current();
		quietDockNames(!!previewData || !!over);
		if (index !== null) void pinRunningApp(app, storedPinIndex(index));
		else if (!strayed.current && !held.current && isTremble(info)) void handleAppClick(app);
	};

	// ── With a finger ──
	useEffect(watchTouch, []);
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		const unlisten = listen(
			"touch-edge-trigger",
			() => {
				setIsEdgeHovered(true);
				clearTimeout(timer);
				timer = setTimeout(() => setIsEdgeHovered(false), TOUCH_REVEAL_MS);
			},
			// Without it, the edge of the Island or of another display would open this one too.
			{ target: getCurrentWebviewWindow().label }
		);
		return () => {
			clearTimeout(timer);
			void unlisten.then((stop) => stop());
		};
	}, []);
	const [longPress] = useState(createLongPress);
	/** What the finger did was to stay on an icon: letting go of it is not a click. */
	const held = useRef(false);
	const heldTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(heldTimer.current), []);
	/** Staying on an icon shows its windows, and staying longer, its menu. */
	const pressLong = (e: React.PointerEvent) => {
		held.current = false;
		clearTimeout(heldTimer.current);
		const icon = (e.target as Element).closest<HTMLElement>(".dock-icon-wrapper");
		if (!icon || !isTouch(e) || (e.target as Element).closest(".dock-preview")) return;
		const { pointerId, clientX, clientY } = e;
		const letGoOf = () => {
			held.current = true;
			window.dispatchEvent(new PointerEvent("pointercancel", { pointerId }));
		};
		const showWindows = () => {
			letGoOf();
			setIsDockHovered(true);
			setSwiped(icon.dataset.dockKey!);
			hoverDockItem(icon.dataset.dockKey!);
			// A finger does not leave: it only stops touching.
			heldTimer.current = setTimeout(() => {
				setIsDockHovered(false);
				hoverDockItem(null);
			}, HELD_MS);
		};
		const showMenu = () => {
			letGoOf();
			clearTimeout(heldTimer.current);
			setIsDockHovered(false);
			hoverDockItem(null);
			icon.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX, clientY }));
		};
		const app = icon.dataset.dockKey ? shownItem(icon.dataset.dockKey) : undefined;
		const hasWindows = !!app?.is_running && !app.is_background;
		longPress.down(e, ...(hasWindows ? [showWindows, showMenu] : [showMenu]));
	};
	/** What Windows makes of the same finger: a click, or its own menu. */
	const skipHeld = (e: React.MouseEvent) => {
		if (held.current && e.nativeEvent.isTrusted) {
			e.stopPropagation();
			e.preventDefault();
		}
	};

	const livePeek = useFlag("bloom-dock-live-peek", false);
	const peekedRef = useRef<number | null>(null);
	/** Asks the overlay of this display to show a window at real size, or to stop. */
	const peekWindow = (hwnd: number | null) => {
		const next = livePeek && !batterySaver ? hwnd : null;
		if (next === peekedRef.current) return;
		peekedRef.current = next;
		emitTo(overlayLabel(), "bloom-live-peek", { hwnd: next }).catch(() => {});
	};
	useEffect(() => {
		if (!previewData || barGone) now.current.peekWindow(null);
	}, [previewData, barGone]);

	// The icons get the same functions every time, so only the ones that change
	// are drawn; these find what the Dock does now.
	const doing = {
		side,
		startPinDrag,
		handlePinDrag,
		handleDragEnd,
		startRunningDrag,
		runningDropIndex,
		endRunningDrag,
		clickApp,
		handleMiddleClick,
		openMenu,
		handleClosePreview,
		showActionError,
		peekWindow,
		snapWindow,
		toggleSound: (app: AppInfo) => toggleSound(app)
	};
	const now = useRef(doing);
	now.current = doing;
	const itemActions = useMemo<DockItemActions>(() => {
		const stray = (info: DragInfo) => {
			if (!isTremble(info)) strayed.current = true;
			return strayed.current;
		};
		return {
			press: (e, app) => {
				dragPointer.current = e.pointerId;
				pressIcon(
					e,
					app.is_pinned
						? {
								onStart: () => now.current.startPinDrag(),
								onMove: (info) => {
									if (stray(info)) now.current.handlePinDrag(app, info);
								},
								onEnd: (info) => now.current.handleDragEnd(app, info)
							}
						: {
								onStart: () => now.current.startRunningDrag(),
								onMove: (info) => {
									stray(info);
									setPinInsertIndex(now.current.runningDropIndex(info.x));
								},
								onEnd: (info) => now.current.endRunningDrag(app, info)
							},
					now.current.side
				);
			},
			click: (e, app) => {
				e.stopPropagation();
				// The click that ends a drag isn't a click on the app.
				if (!reorderingPins.current && !runningDragRef.current) now.current.clickApp(app, e);
			},
			auxClick: (e, app) => now.current.handleMiddleClick(e, app),
			menu: (e, app, id) => now.current.openMenu(e, id, { kind: "app", app }),
			hover: hoverDockItem,
			pickWindow: (hwnd) => {
				invoke("focus_window", { hwnd }).catch(now.current.showActionError);
				hoverDockItem(null);
				setPreviewData(null);
			},
			closeWindow: (hwnd) => void now.current.handleClosePreview(hwnd),
			peekWindow: (hwnd) => now.current.peekWindow(hwnd),
			snapWindow: (hwnd, preset) => now.current.snapWindow(hwnd, preset),
			toggleSound: (app) => now.current.toggleSound(app)
		};
	}, []);

	useEffect(() => {
		// Only report true dock-window hover, not the edge-hover from Rust,
		// to avoid a feedback loop that keeps the dock open.
		invoke("set_dock_hovered", { hovered: isDockHovered }).catch(() => {});
	}, [isDockHovered]);

	useEffect(() => {
		const handleBlur = () => {
			closeMenu();
			closePopup();
			// Another program is in front: the keyboard is its.
			setKeyboard(false);
		};
		window.addEventListener("blur", handleBlur);
		return () => window.removeEventListener("blur", handleBlur);
	}, []);

	// React never hears the pointer leave something that is gone: a program closed
	// from its preview would keep the Dock out, and its preview waiting.
	useEffect(() => {
		const timer = setTimeout(() => {
			// What a finger opened goes by its own time.
			if (held.current || dockRef.current?.matches(":hover")) return;
			setIsDockHovered(false);
			hoverDockItem(null);
		}, 200);
		return () => clearTimeout(timer);
	}, [dockItems]);

	/** The icon two fingers went up on: its preview shows at once, even with previews off. */
	const [swiped, setSwiped] = useState<string | null>(null);
	const previewOpen = !!previewData;
	useEffect(() => {
		if (previewOpen)
			return () => {
				previewClosedAt.current = performance.now();
			};
	}, [previewOpen]);

	useHoverEffect((hoveredApp) => {
		if (previewTimerRef.current) clearTimeout(previewTimerRef.current);

		if (!hoveredApp || over) setSwiped(null);
		if (!hoveredApp) {
			const timer = setTimeout(() => setPreviewData(null), 100);
			return () => clearTimeout(timer);
		}

		const app = isDragging ? undefined : shownItem(hoveredApp);
		const wanted = !!app && swiped === hoveredApp;
		if (!app?.is_running || app.is_background || !(dockPreviewEnabled || wanted) || over) {
			setPreviewData(null);
			return;
		}

		const key = hoveredApp;
		const thumbs = thumbsRef.current;
		const windows = app.all_hwnds ?? (app.hwnd ? [[app.hwnd, app.name] as [number, string]] : []);
		const open = new Set(dockItems.flatMap(windowsOf));
		for (const hwnd of thumbs.keys()) if (!open.has(hwnd)) thumbs.delete(hwnd);
		// Its own preview is up already: only the windows that closed go.
		setPreviewData((prev) => {
			if (prev?.id !== key) return prev;
			const previews = prev.previews.filter(({ hwnd }) => windows.some(([open]) => open === hwnd));
			if (previews.length === prev.previews.length) return prev;
			return previews.length ? { ...prev, previews } : null;
		});

		const show = () => {
			// Last used first, as far as it is known. The order stays while it is open.
			const usedAt = (hwnd: number) => thumbs.get(hwnd)?.lastFocused ?? 0;
			setPreviewData((prev) => {
				const shown = prev?.id === key ? prev.previews.map(({ hwnd }) => hwnd) : [];
				const place = (hwnd: number) => (shown.includes(hwnd) ? shown.indexOf(hwnd) : shown.length);
				const previews = [...windows]
					.sort(([a], [b]) => place(a) - place(b) || usedAt(b) - usedAt(a))
					.map(([hwnd, title]) => ({ hwnd, title, image: thumbs.get(hwnd)?.image ?? null }));
				return previews.length ? { id: key, previews } : null;
			});
			for (const [hwnd] of windows) {
				// Without a picture (minimized before Bloom started) its card shows the icon.
				invoke<[string, number] | null>("capture_window_thumbnail", {
					hwnd,
					maxWidth: 320,
					maxHeight: 200
				})
					.then((result) => {
						if (!result) return;
						const [image, lastFocused] = result;
						thumbs.set(hwnd, { image, lastFocused });
						setPreviewData((prev) =>
							prev?.previews.some((preview) => preview.hwnd === hwnd && preview.image !== image)
								? {
										...prev,
										previews: prev.previews.map((preview) =>
											preview.hwnd === hwnd ? { ...preview, image } : preview
										)
									}
								: prev
						);
					})
					.catch(() => {});
			}
		};
		// Moving along the bar with a preview up, the next one takes its place at once.
		const warm = previewOpen || performance.now() - previewClosedAt.current < 500;
		previewTimerRef.current = setTimeout(show, wanted ? 0 : warm ? 60 : 300);
		return () => clearTimeout(previewTimerRef.current);
	}, [isDragging, shownItems, dockPreviewEnabled, over, swiped]);

	// ── Keyboard ──
	/** The icon the arrows are on, and the only one Tab reaches. */
	const [navKey, setNavKey] = useState<string | null>(null);
	const navKeyRef = useRef(navKey);
	navKeyRef.current = navKey;
	const navItems = () =>
		Array.from(dockRef.current?.querySelectorAll<HTMLElement>("[data-dock-nav]") ?? []);
	const focusNav = () => {
		const items = navItems();
		const item = items.find((el) => el.dataset.dockNav === navKeyRef.current) ?? items[0];
		item?.focus({ preventScroll: true });
	};
	const overlaid = !!over || popupOpen;
	// Borrowed while nothing over the bar holds it, so closing a menu comes back to
	// its icon; letting go of it gives it back to the program in front before.
	useEffect(() => {
		if (keyboard && !overlaid) return borrowKeyboard(focusNav);
	}, [keyboard, overlaid]);
	// The focused icon can go: its program closed.
	useEffect(() => {
		if (keyboard && !overlaid && !dockRef.current?.contains(document.activeElement)) focusNav();
	}, [dockItems, dockExtras, dockGroups]);
	useEffect(() => {
		if (barGone) setKeyboard(false);
	}, [barGone]);
	const focusModeRef = useRef(focusMode);
	focusModeRef.current = focusMode;
	useEffect(() => {
		const unlisten = listen("dock-keyboard-focus", () => {
			if (focusModeRef.current) return;
			setKeyboard(true);
			focusNav();
		});
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, []);
	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (!keyboard || overlaid) return;
		const items = navItems();
		const item = (e.target as HTMLElement).closest<HTMLElement>("[data-dock-nav]");
		if (e.key === "Escape") {
			e.preventDefault();
			(document.activeElement as HTMLElement | null)?.blur();
			return setKeyboard(false);
		}
		if (e.key === "Tab") return e.preventDefault();
		// A real button clicks itself. The menu key and Shift+F10 need nothing here.
		if ((e.key === "Enter" || e.key === " ") && item && !(item instanceof HTMLButtonElement)) {
			e.preventDefault();
			if (!e.repeat) item.click();
			return;
		}
		// In a column, up and down go along the bar.
		const along: Record<string, string> = upright
			? { ArrowUp: "ArrowLeft", ArrowDown: "ArrowRight", ArrowLeft: "ArrowUp", ArrowRight: "ArrowUp" }
			: flow() === -1
				? { ArrowLeft: "ArrowRight", ArrowRight: "ArrowLeft" }
				: {};
		const next = dockStep(along[e.key] ?? e.key, item ? items.indexOf(item) : -1, items.length);
		if (next === null) return;
		e.preventDefault();
		items[next].focus({ preventScroll: true });
	};

	// ── Calls for attention ──
	const dockItemsRef = useRef(dockItems);
	dockItemsRef.current = dockItems;
	useEffect(() => {
		const unlisten = listen<{ hwnd: number; flashing: boolean }>("window-flash", ({ payload }) => {
			const { hwnd, flashing } = payload;
			if (!flashing) return stopCalling((other) => other === hwnd);
			if (hwnd === frontRef.current) return;
			setCalling((now) => (now.has(hwnd) ? now : new Set(now).add(hwnd)));
			if (
				localStorage.getItem("bloom-dock-flash-alerts") !== "false" &&
				dockItemsRef.current.some((app) => windowsOf(app).includes(hwnd))
			)
				setAlertPeek((n) => n + 1);
		});
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, []);
	const isCalling = (app: AppInfo) =>
		flashAlerts && !focusMode && windowsOf(app).some((hwnd) => calling.has(hwnd));

	// ── Sound of each program ──
	const audioBadge = useFlag("bloom-dock-audio-badge");
	const [sounds, setSounds] = useState<Record<string, AppSound>>({});
	const heard = useRef(new Map<number, number>());
	/** Changes when the user mutes something: what was asked before is old by then. */
	const soundTurn = useRef(0);
	useEffect(() => {
		if (!audioBadge || barGone) return;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout>;
		const poll = async () => {
			const turn = soundTurn.current;
			const meters = await invoke<AudioMeter[]>("get_audio_meters").catch(() => []);
			if (stopped) return;
			// Only once this one is answered: they never pile up.
			timer = setTimeout(poll, 700);
			if (turn !== soundTurn.current) return;
			const at = performance.now();
			hear(heard.current, meters, at);
			const next: Record<string, AppSound> = {};
			for (const app of dockItemsRef.current) {
				const sound = app.is_running ? soundOf(app, meters, heard.current, at) : null;
				if (sound) next[itemKey(app)] = sound;
			}
			setSounds((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
		};
		void poll();
		return () => {
			stopped = true;
			clearTimeout(timer);
			setSounds({});
		};
	}, [audioBadge, barGone]);
	const toggleSound = (app: AppInfo) => {
		const key = itemKey(app);
		const sound = sounds[key];
		if (!sound) return;
		const muted = !sound.muted;
		soundTurn.current++;
		// Its badge stays until it is heard again.
		if (!muted) for (const pid of sound.pids) heard.current.set(pid, performance.now());
		setSounds((all) => ({ ...all, [key]: { ...sound, muted } }));
		Promise.all(sound.pids.map((pid) => invoke("set_app_muted", { pid, muted })))
			.catch(showActionError)
			.finally(() => soundTurn.current++);
	};

	// ── Wheel ──
	const swipePreview = useFlag("bloom-dock-swipe-preview");
	const swipe = useMemo(() => createSwipe(), []);
	const openBySwipe = (e: React.WheelEvent) => {
		const target = e.target as Element;
		const icon = target.closest<HTMLElement>("[data-dock-key]");
		// With Ctrl it is two fingers pinching.
		if (!icon || e.ctrlKey || target.closest(".dock-preview")) return;
		// What is under the fingers follows them: when they go up it scrolls down, which
		// is a positive deltaY.
		if (swipe(e.deltaY) === 1) setSwiped(icon.dataset.dockKey!);
	};
	const wheelVolume = useFlag("bloom-dock-wheel-volume", false);
	const [volumeNote, setVolumeNote] = useState<{ key: string; percent: number } | null>(null);
	useEffect(() => {
		if (!volumeNote) return;
		const timer = setTimeout(() => setVolumeNote(null), 1200);
		return () => clearTimeout(timer);
	}, [volumeNote]);
	/** One run of the wheel over the same place: its level and what it changes. */
	const wheelRef = useRef<{
		key: string;
		at: number;
		rest: number;
		steps: number;
		level?: number;
		pids: number[];
	} | null>(null);
	const sendVolume = useTrailingThrottle((pids: number[] | null, volume: number) => {
		if (!pids) invoke("set_volume", { volume }).catch(() => {});
		else for (const pid of pids) invoke("set_app_volume", { pid, volume }).catch(() => {});
	}, 60);
	const turnVolume = (key: string) => {
		const gesture = wheelRef.current;
		if (!gesture || gesture.key !== key || gesture.level === undefined || !gesture.steps) return;
		gesture.level = Math.min(1, Math.max(0, gesture.level + gesture.steps * WHEEL_VOLUME_STEP));
		gesture.steps = 0;
		// The master volume has its own bar on screen (volume-change).
		if (key) setVolumeNote({ key, percent: Math.round(gesture.level * 100) });
		sendVolume(key ? gesture.pids : null, gesture.level);
	};
	const handleWheel = (e: React.WheelEvent) => {
		if (over || popupOpen) return;
		// The volume has the whole wheel, both ways.
		if (!wheelVolume) {
			if (swipePreview) openBySwipe(e);
			return;
		}
		const target = e.target as Element;
		const icon = target.closest<HTMLElement>("[data-dock-key]");
		// The previews scroll, and the other icons have no volume.
		if (target.closest(".dock-preview") || (!icon && target.closest(".dock-icon-wrapper, button")))
			return;
		const key = icon?.dataset.dockKey ?? "";
		const app = key ? shownItem(key) : undefined;
		if (key && !app) return;
		let gesture = wheelRef.current;
		if (!gesture || gesture.key !== key || e.timeStamp - gesture.at > 600) {
			const started = { key, at: e.timeStamp, rest: 0, steps: 0, pids: [] as number[] };
			gesture = wheelRef.current = started;
			const ready = (level: number) => {
				if (wheelRef.current !== started) return;
				wheelRef.current.level = level;
				turnVolume(key);
			};
			if (app) {
				invoke<{ pid: number; process_path: string | null; volume: number }[]>("get_audio_sessions")
					.then((sessions) => {
						const own = sessionsOf(app, sessions);
						started.pids = own.map((session) => session.pid);
						if (own.length) ready(own[0].volume);
					})
					.catch(() => {});
			} else {
				invoke<{ volume: number }>("get_volume_state")
					.then((state) => ready(state.volume))
					.catch(() => {});
			}
		}
		const [steps, rest] = wheelSteps(gesture.rest, e.deltaY);
		gesture.at = e.timeStamp;
		gesture.rest = rest;
		gesture.steps += steps;
		if (!steps) return;
		if (app) {
			// Its name shows the level: the windows' preview would cover it.
			clearTimeout(previewTimerRef.current);
			setPreviewData(null);
		}
		turnVolume(key);
	};

	/** Marks the program in front (see .is-front in Dock.css). */
	const frontClass = (app: AppInfo) =>
		dockActiveStyle !== "none" && windowsOf(app).includes(frontWindow)
			? ` is-front front-${dockActiveStyle}`
			: "";

	/** Keeps an icon up while what it opened is over the bar (see .dock-icon in Dock.css). */
	const raised = (key: string) => over?.key === key && !isDragging;
	const raisedClass = (key: string) => (raised(key) ? " is-raised" : "");

	// The name of the icon under the pointer does not show with its windows or a menu.
	const isQuiet = !!previewData || !!over || isDragging;
	useLayoutEffect(() => quietDockNames(isQuiet), [isQuiet]);
	const renderTooltip = (key: string, name: string) => (
		<DockItemName id={key} name={name} side={side} />
	);
	/** Between an icon and the edge of the screen, when the bar does not touch it. */
	const reach = <span className="dock-reach" />;

	/** A program's image, and whether the user gave it to it. */
	const imageOf = (app: AppInfo) => {
		const isHost = isBrowserHost(app.path);
		const cacheKey = isHost
			? `${app.path}:${app.name.toLowerCase()}`
			: app.hwnd
				? `${app.path}-${app.hwnd}`
				: app.path;
		// Running host items must not use the shared path fallback: the
		// browser and its PWAs share one path, so it would leak one item's
		// icon onto the others.
		const allowPathFallback = !isHost || !app.is_running;
		const customIcon = customIcons[cacheKey] || (allowPathFallback && customIcons[app.path]);
		const icon =
			customIcon ||
			iconsRef.current[dockIconKey(app, isHost)] ||
			iconsRef.current[cacheKey] ||
			(allowPathFallback && iconsRef.current[app.path]) ||
			app.icon ||
			(app.path === "bloom-settings" ? "/bloom-settings-sliders.png" : undefined);
		return { icon, custom: !!customIcon };
	};

	/** In the Bloom style every program is a flower, but Bloom itself and those
	 * with an image of the user's. */
	const canBeFlower = (app: AppInfo) => dockIconStyle === "bloom" && !isBloomItself(app);
	const isFlower = (app: AppInfo) => canBeFlower(app) && !imageOf(app).custom;
	const lookOf = (app: AppInfo) =>
		isFlower(app)
			? (flowerCatalog()?.bloomLook(app.name, app.executable ?? app.path, flowers) ?? null)
			: null;

	const renderApp = ({ id: key, app, more }: DockButton, marks: string, dots: boolean) => {
		const isOpen = app.is_running && !app.is_background;
		const text =
			!isOpen || !(apart || labels === "names")
				? undefined
				: (apart && app.all_hwnds?.[0]?.[1]) || app.name;
		const badge = dockBadges ? (badgeCounts[key] ?? 0) : 0;
		const calls = isCalling(app);
		const sound = sounds[key];
		const minimized = isOpen && isMinimized(app);
		const progress = !showsProgress
			? undefined
			: working.has(key)
				? working.get(key)
				: titleProgress[key];
		const label = [
			app.name,
			text !== app.name && text,
			dots &&
				(app.is_background
					? t("ui.dock.runningInBackground")
					: tCount("ui.dock.countOpenWindows", app.all_hwnds?.length ?? 1)),
			minimized && t("dock5d.minimized"),
			progress !== undefined &&
				(progress === null
					? t("dock5d.working")
					: t("dock5d.progress", { percent: progress })),
			badge > 0 && tCount("dock.badge.unread", badge),
			sound && (sound.muted ? t("wire3c.dock.muted") : t("wire3c.dock.playing")),
			calls && t("dock.a11y.attention")
		]
			.filter(Boolean)
			.join(", ");
		return (
			<DockAppItem
				key={key}
				id={key}
				app={app}
				icon={imageOf(app).icon ?? undefined}
				bloom={isBloomItself(app)}
				look={lookOf(app)}
				tone={dockIconTone}
				marks={`${frontClass(app)}${dropTargetKey === key ? " dock-drop-target" : ""}${calls ? " is-calling" : ""}${liftedKey === key ? " is-lifted" : ""}${minimized ? " is-minimized" : ""}${marks}`}
				front={windowsOf(app).includes(frontWindow)}
				raised={raised(key)}
				launching={isLaunching(key)}
				launchAnim={launchAnim}
				side={side}
				movable={!more}
				text={text}
				aura={auras && isOpen && !batterySaver}
				progress={progress}
				preview={previewData?.id === key ? previewData.previews : null}
				dots={dots}
				badge={badge}
				sound={sound && (sound.muted ? "muted" : "playing")}
				label={label}
				tabbable={key === tabKey}
				note={
					liftedKey === key
						? t("wire3c.dock.dropToUnpin")
						: volumeNote?.key === key
							? t("dock.wheel.level", { name: app.name, percent: volumeNote.percent })
							: undefined
				}
				actions={itemActions}
			/>
		);
	};

	const divider = (
		<div
			className="dock-app-divider"
			role="separator"
			aria-orientation={upright ? "horizontal" : "vertical"}
		/>
	);
	const isRunningApart =
		dockSeparatorEnabled && unpinnedItems.length > 0 && (pinnedItems.length > 0 || !!startItem);
	const isExtrasRight = dockExtrasPosition === "right" && dockExtras.length > 0;
	const isExtrasLeft = dockExtrasPosition === "left" && dockExtras.length > 0;
	const hasEnd = dockShowHiddenIcons || showsWorkspaces || showsDesktops || showsClock;
	/** In `split`, what goes together in a capsule with its own glass. */
	const capsule = (id: string, isThere: boolean, content: React.ReactNode) =>
		!split
			? content
			: isThere && (
					<div key={id} className="dock-segment">
						<EdgeSurface edge={side} closedBottom reflective={edgeShineEnabled} followPointer />
						{content}
					</div>
				);
	/** What comes after each icon that can have a line of the user's: one is never drawn next
	 * to another nor at the end of the bar. */
	const inOrder = [
		...pinnedItems.map(itemKey),
		...dockGroups.map((group) => `group:${group.id}`),
		(isRunningApart || split) && "|",
		...unpinnedItems.map(itemKey),
		(isExtrasRight || split) && "|",
		hasEnd && "end"
	].filter(Boolean);
	const divided = new Set(
		separators.filter((id) => {
			const next = inOrder[inOrder.indexOf(id) + 1];
			return inOrder.includes(id) && next !== undefined && next !== "|";
		})
	);
	/** A program with all its icons, and the user's line after it. */
	const renderProgram = (app: AppInfo, dots: boolean, before = "", after = "") => {
		const own = buttonsOf(app);
		return (
			<Fragment key={itemKey(app)}>
				{own.map((button, i) =>
					renderApp(button, `${i ? "" : before}${i < own.length - 1 ? "" : after}`, dots)
				)}
				{divided.has(itemKey(app)) && divider}
			</Fragment>
		);
	};

	// In the order of the bar: Tab reaches the first until the arrows move.
	const extraKeys = dockExtras.map((extra) => extra.id);
	const navKeys = [
		startItem && itemKey(startItem),
		dockTaskView && "task-view",
		...(dockExtrasPosition === "left" ? extraKeys : []),
		...pinnedItems.flatMap(buttonsOf).map(({ id }) => id),
		...dockGroups.map((group) => `group:${group.id}`),
		...unpinnedItems.flatMap(buttonsOf).map(({ id }) => id),
		...(dockExtrasPosition === "right" ? extraKeys : []),
		dockShowHiddenIcons && "tray-overflow",
		showsWorkspaces && "workspaces",
		"desktop"
	].filter(Boolean) as string[];
	const tabKey = navKey && navKeys.includes(navKey) ? navKey : navKeys[0];
	const navProps = (key: string, label: string) => ({
		"data-dock-nav": key,
		role: "button",
		"aria-label": label,
		tabIndex: key === tabKey ? 0 : -1
	});

	const catalog = dockIconStyle === "bloom" ? flowerCatalog() : null;
	const renderExtra = (extra: DockExtra) => (
		<m.div
			key={extra.id}
			initial={{ opacity: 0, scale: 0 }}
			animate={{ opacity: 1, scale: 1 }}
			className={`dock-icon-wrapper${raisedClass(extra.id)}`}
			data-extra-id={extra.id}
			{...navProps(extra.id, dockExtraDisplayName(extra))}
			onContextMenu={(e) => openMenu(e, extra.id, { kind: "extra", extra })}
			onMouseEnter={() => hoverDockItem(extra.id)}
			onMouseLeave={() => hoverDockItem(null)}
			onMouseDown={(e) => {
				if (e.button === 1) e.preventDefault();
			}}
			onClick={(e) => {
				e.stopPropagation();
				handleExtraClick(extra, e);
			}}
		>
			{renderTooltip(extra.id, dockExtraDisplayName(extra))}
			{reach}
			<div className="dock-icon">
				{catalog ? (
					<BloomBadge
						look={catalog.bloomLookOf(extra.kind === "custom" ? "custom-folder" : extra.kind)}
						tone={dockIconTone}
						label={dockExtraDisplayName(extra)}
						dot={extra.kind === "recycle-bin" && extra.full}
					/>
				) : extra.icon ? (
					<img src={extra.icon} alt={dockExtraDisplayName(extra)} draggable={false} />
				) : (
					<div className="fallback-icon" role="img" aria-label={dockExtraDisplayName(extra)}>
						{dockExtraDisplayName(extra)[0]}
					</div>
				)}
			</div>
		</m.div>
	);

	const overGroup =
		over?.kind === "group" ? dockGroups.find((group) => group.id === over.id) : undefined;

	const renderGroupApp = (group: DockGroup, path: string) => {
		const icon = groupAppIcon(path);
		if (catalog) {
			return (
				<BloomBadge
					key={path}
					look={catalog.bloomLook(
						groupAppName(group, path),
						findGroupApp(path)?.executable ?? path,
						flowers
					)}
					icon={icon}
					tone={dockIconTone}
				/>
			);
		}
		return icon ? (
			<img key={path} src={icon} alt="" draggable={false} />
		) : (
			<div key={path} className="dock-group-placeholder" />
		);
	};

	const renderGroup = (group: DockGroup) => {
		const groupKey = `group:${group.id}`;
		return (
			<Fragment key={groupKey}>
				<m.div
					initial={{ opacity: 0, scale: 0 }}
					animate={{ opacity: 1, scale: 1 }}
					className={`dock-icon-wrapper${raisedClass(groupKey)}${dropTargetKey === groupKey ? " dock-drop-target" : ""}`}
					data-group-id={group.id}
					{...navProps(groupKey, group.name)}
					onContextMenu={(e) => openMenu(e, groupKey, { kind: "group", group })}
					onMouseEnter={() => hoverDockItem(groupKey)}
					onMouseLeave={() => hoverDockItem(null)}
					onClick={(e) => {
						e.stopPropagation();
						handleGroupClick(group, e);
					}}
				>
					{renderTooltip(groupKey, group.name)}
					{reach}
					<div className="dock-icon">
						<div
							className={`dock-group-mosaic${group.apps.length === 1 ? " single" : ""}`}
							role="img"
							aria-label={group.name}
						>
							{group.apps.slice(0, 4).map((path) => renderGroupApp(group, path))}
						</div>
					</div>
				</m.div>
				{divided.has(groupKey) && divider}
			</Fragment>
		);
	};

	// The bar and what is in it slide to their new places when the row changes.
	const row = [
		startItem && "start",
		dockTaskView && "task-view",
		dockExtrasPosition,
		...dockExtras.map((extra) => extra.id),
		...pinnedItems.flatMap(buttonsOf).map(({ id }) => id),
		...dockGroups.map((group) => group.id),
		dockSeparatorEnabled,
		...unpinnedItems.flatMap(buttonsOf).map(({ id }) => id),
		dockShowHiddenIcons,
		showsWorkspaces,
		showsDesktops,
		showsClock,
		...divided,
		labels,
		labelsShown,
		fit
	].join("\n");
	useFlip(dockRef, ".dock-icon-wrapper, .dock-app-divider", [row, isExpanded], settleBar);
	const barWidth = useRef({ row: "", width: 0 });
	const glide = useRef<Animation | null>(null);
	useLayoutEffect(() => {
		const bar = dockRef.current!;
		const size = upright ? "height" : "width";
		const from = parseFloat(getComputedStyle(bar)[size]);
		glide.current?.cancel();
		const before = barWidth.current;
		const width = parseFloat(getComputedStyle(bar)[size]);
		barWidth.current = { row, width };
		// The first time, and when it is folded or stretched, it moves by itself.
		if (!isExpanded || isHidden || barLength !== null || !before.width || before.row === row) return;
		const start = glide.current?.playState === "running" ? from : before.width;
		if (Math.abs(start - width) < 1 || reducedMotion()) return;
		moveBar();
		glide.current = bar.animate({ [size]: [`${start}px`, `${width}px`] }, GLIDE);
		glide.current.onfinish = settleBar;
		requestAnimationFrame(() => updateDockRectRef.current());
	}, [row, isExpanded, isHidden, barLength, upright]);
	useLayoutEffect(replaceDragged);
	const springs = useSprings();

	const isOpen = isExpanded && !isHidden && isVisible;
	const length = isOpen ? (barLength ?? "auto") : 34;
	const depth = isOpen ? "auto" : 34;
	/** How far it is past the edge of the screen. */
	const away = !isReady || !isVisible ? 150 : isHidden ? 100 : 0;
	const outwards = side === "left" ? -1 : 1;
	/** Those at the edge of the screen are square, unless the bar floats. */
	const corner = (isFree: boolean) =>
		!(isImpacted || isExpanded) || isHidden || !isVisible
			? 17
			: shape !== "full-width" && (floating || isFree)
				? radius
				: 0;
	const slide = { type: "spring", stiffness: 400, damping: 35, mass: 0.8 } as const;
	/** Beside the bar it grows upwards from its button. */
	const trayBottom = upright ? Math.max(8, viewportHeight - popupAt.y - 18) : popupAt.bottom;
	const addAt = upright ? popupBox(popupAt, 340, 420) : { bottom: popupAt.bottom };
	const flowerAt = over?.kind === "flower" && upright ? popupBox(over, 340, 430) : null;

	return (
		<div
			className={`dock-container dock-side-${side} dock-${shape} ${split ? "dock-floating" : ""} ${isDragging ? "dragging" : ""}`}
			style={{ "--dock-margin": `${margin}px` } as React.CSSProperties}
			onClick={closeMenu}
		>
			<div
				style={{
					boxSizing: "border-box",
					width: "100%",
					height: "100%",
					padding: margin,
					display: "flex",
					justifyContent: upright ? (side === "left" ? "flex-start" : "flex-end") : "center",
					alignItems: upright ? "center" : "flex-end"
				}}
			>
				<m.div
					// At another edge of the screen it comes in again, from there.
					key={side}
					ref={dockRef}
					onAnimationComplete={settleBar}
					className={`dock ${isExpanded && !isHidden ? "dock-expanded" : ""} ${isImpacted && !isExpanded && !isHidden ? "dock-impacted" : ""} ${dockIconOnly ? "dock-icon-only" : ""} ${dockIconStyle === "mono" ? "dock-icons-mono" : ""} ${isAdaptive ? "dock-adaptive" : ""} ${lensOn ? "dock-lens" : ""} ${keyboard ? "dock-keyboard" : ""} ${labelsShown ? "" : "dock-labels-hidden"} badges-${badgeStyle}`}
					onKeyDown={handleKeyDown}
					onFocus={(e) => {
						const item = (e.target as Element).closest<HTMLElement>("[data-dock-nav]");
						if (item) setNavKey(item.dataset.dockNav!);
					}}
					// The mouse takes over.
					onPointerDown={() => setKeyboard(false)}
					onPointerDownCapture={pressLong}
					onPointerMoveCapture={longPress.move}
					onPointerUpCapture={longPress.cancel}
					onPointerCancelCapture={longPress.cancel}
					onClickCapture={skipHeld}
					onContextMenuCapture={skipHeld}
					onWheel={handleWheel}
					onMouseEnter={() => setIsDockHovered(true)}
					onMouseMove={
						lensOn
							? (e) => {
									if (isDragging || runningDragRef.current || over) return;
									// Over the windows' preview, the lens stays on their icon.
									if (!(e.target as Element).closest(".dock-preview")) lens.move(upright ? e.clientY : e.clientX);
								}
							: undefined
					}
					onMouseLeave={() => {
						setIsDockHovered(false);
						hoverDockItem(null);
					}}
					initial={{
						x: upright ? 150 * outwards : 0,
						y: upright ? 0 : -800,
						opacity: 1,
						width: 34,
						height: 34,
						borderTopLeftRadius: 17,
						borderTopRightRadius: 17,
						borderBottomLeftRadius: 17,
						borderBottomRightRadius: 17
					}}
					animate={{
						x: upright ? away * outwards : 0,
						y: upright ? 0 : isReady ? away : -800,
						width: upright ? depth : length,
						height: upright ? length : depth,
						borderTopLeftRadius: corner(side !== "left"),
						borderTopRightRadius: corner(side !== "right"),
						borderBottomLeftRadius: corner(side === "right"),
						borderBottomRightRadius: corner(side === "left"),
						opacity: isVisible ? 1 : 0
					}}
					transition={{
						x: slide,
						y: slide,
						width: springs.box,
						height: springs.box,
						borderTopLeftRadius: springs.radius,
						borderTopRightRadius: springs.radius,
						borderBottomLeftRadius: springs.radius,
						borderBottomRightRadius: springs.radius,
						opacity: { type: "tween", duration: 0.2 }
					}}
					style={
						{
							originX: side === "bottom" ? 0.5 : side === "left" ? 0 : 1,
							originY: upright ? 0.5 : 1,
							minWidth: 34,
							"--radius-shell": `${shape === "full-width" ? 18 : radius}px`,
							"--lens-over": `${lensOver}px`
						} as React.CSSProperties
					}
					onContextMenu={(e) => openMenu(e, "dock", { kind: "dock" })}
				>
					{!isOpen || !(split || bare) ? (
						<EdgeSurface
							edge={side}
							flares={isExpanded && !isHidden && shape === "docked"}
							closedBottom={floating}
							reflective={edgeShineEnabled}
							followPointer
						/>
					) : split ? (
						<div ref={lensProbe} className="edge-surface dock-probe" />
					) : shape === "shelf-3d" ? (
						<div className="edge-surface dock-shelf">
							<span className={`dock-shelf-plane${edgeShineEnabled ? " has-shine" : ""}`} />
						</div>
					) : (
						edgeShineEnabled && <div className="edge-surface dock-hairline" />
					)}
					<AnimatePresence>
						{isExpanded && (
							<m.div
								key="dock-content"
								initial={{ opacity: 0 }}
								animate={{ opacity: 1 }}
								exit={{ opacity: 0 }}
								transition={{ duration: 0.15 }}
								className="dock-reorder-container"
								style={{ "--fit": fit } as React.CSSProperties}
							>
								{capsule(
									"start",
									!!startItem || dockTaskView || isExtrasLeft,
									<>
										{startItem && (
											<m.div
												initial={{ opacity: 0, scale: 0 }}
												animate={{ opacity: 1, scale: 1 }}
												transition={{
													opacity: { duration: 0.15, delay: 0.15 },
													scale: { type: "spring", stiffness: 400, damping: 25, delay: 0.15 }
												}}
												className={`dock-icon-wrapper${raisedClass(itemKey(startItem))}`}
												{...navProps(itemKey(startItem), t("dock.tooltip.start"))}
												onContextMenu={(e) =>
													openMenu(e, itemKey(startItem), { kind: "app", app: startItem })
												}
												onClick={(e) => {
													e.stopPropagation();
													clickApp(startItem, e);
												}}
												onMouseEnter={() => hoverDockItem(itemKey(startItem))}
												onMouseLeave={() => hoverDockItem(null)}
											>
												{renderTooltip(itemKey(startItem), t("dock.tooltip.start"))}
												{reach}
												<div className="dock-icon">
													<img
														src={resolveStartIcon(startIcon)}
														alt={t("dock.tooltip.start")}
														className="bloom-icon-img"
														style={
															startIcon.startsWith("custom:") ? { borderRadius: "8px" } : undefined
														}
														draggable={false}
													/>
												</div>
											</m.div>
										)}

										{dockTaskView && (
											<m.div
												key="task-view"
												initial={{ opacity: 0, scale: 0 }}
												animate={{ opacity: 1, scale: 1 }}
												className={`dock-icon-wrapper${raisedClass("task-view")}`}
												{...navProps("task-view", t("ui.dock.taskView"))}
												onContextMenu={(e) => openMenu(e, "task-view", { kind: "task-view" })}
												onClick={(e) => {
													e.stopPropagation();
													openTaskView();
												}}
												onMouseEnter={() => hoverDockItem("task-view")}
												onMouseLeave={() => hoverDockItem(null)}
											>
												{renderTooltip("task-view", t("ui.dock.taskView"))}
												{reach}
												<div className="dock-icon">
													<TaskViewIcon />
												</div>
											</m.div>
										)}

										{isExtrasLeft && (
											<>
												{dockExtras.map((extra) => renderExtra(extra))}
												{!split && divider}
											</>
										)}
									</>
								)}
								{capsule(
									"pins",
									pinnedItems.length + dockGroups.length > 0,
									<>
										<div ref={pinRowRef} className="dock-reorder-group">
											{pinnedItems.map((app, index) =>
												renderProgram(
													app,
													app.is_running && (dockShowBackgroundApps || !app.is_background),
													pinInsertIndex === index ? " dock-insert-before" : "",
													pinInsertIndex === pinnedItems.length && index === pinnedItems.length - 1
														? " dock-insert-after"
														: ""
												)
											)}
										</div>

										{dockGroups.map((group) => renderGroup(group))}
									</>
								)}
								{capsule(
									"running",
									unpinnedItems.length > 0,
									<>
										{isRunningApart && !split && divider}
										{unpinnedItems.map((app) => renderProgram(app, app.is_running))}
									</>
								)}
								{capsule(
									"end",
									isExtrasRight || hasEnd,
									<>
										{isExtrasRight && (
											<>
												{!split && divider}
												{dockExtras.map((extra) => renderExtra(extra))}
											</>
										)}
										{dockShowHiddenIcons && (
											<button
												ref={trayButtonRef}
												className="dock-icon-wrapper dock-tray-toggle"
												type="button"
												data-dock-nav="tray-overflow"
												tabIndex={tabKey === "tray-overflow" ? 0 : -1}
												aria-label={t("dock.tray.title")}
												aria-expanded={showTrayPopup}
												aria-haspopup="dialog"
												aria-controls={showTrayPopup ? "dock-tray-popup" : undefined}
												onMouseEnter={() => hoverDockItem("tray-overflow")}
												onMouseLeave={() => hoverDockItem(null)}
												onClick={(event) => {
													event.stopPropagation();
													if (showTrayPopup) closePopup();
													else {
														closeMenu();
														setShowAddPopup(false);
														hoverDockItem(null);
														setPreviewData(null);
														setShowTrayPopup(true);
													}
												}}
											>
												{!showTrayPopup && renderTooltip("tray-overflow", t("dock.tray.title"))}
												{reach}
												<span className="dock-icon">
													<ChevronUp />
												</span>
											</button>
										)}
										{showsWorkspaces && (
											<button
												className={`dock-icon-wrapper dock-workspaces${raisedClass("workspaces")}`}
												type="button"
												data-workspaces-button
												data-dock-nav="workspaces"
												tabIndex={tabKey === "workspaces" ? 0 : -1}
												aria-label={t("dock5d.workspaces.title")}
												aria-expanded={over?.kind === "workspaces"}
												aria-haspopup="dialog"
												onMouseEnter={() => hoverDockItem("workspaces")}
												onMouseLeave={() => hoverDockItem(null)}
												onClick={(event) => {
													event.stopPropagation();
													if (over?.kind === "workspaces") return closeMenu();
													closePopup();
													setOver({
														kind: "workspaces",
														key: "workspaces",
														...anchorOver(event.currentTarget)
													});
												}}
											>
												{renderTooltip("workspaces", t("dock5d.workspaces.title"))}
												{reach}
												<span className="dock-icon">
													<LayoutPanelLeft />
												</span>
											</button>
										)}
										{showsDesktops && <VirtualDesktopPills side={side} onError={showActionError} />}
										{showsClock && <DockClockCorner side={side} />}
									</>
								)}
							</m.div>
						)}
					</AnimatePresence>
					{isExpanded && !isHidden && (
						<button
							type="button"
							data-dock-nav="desktop"
							tabIndex={tabKey === "desktop" ? 0 : -1}
							className="dock-desktop-corner"
							aria-label={t("dock.menu.showDesktop")}
							title={t("dock.menu.showDesktop")}
							onClick={(e) => {
								e.stopPropagation();
								// The second click of a double click would bring everything back.
								if (e.detail < 2) toggleDesktop();
							}}
						/>
					)}
				</m.div>
			</div>

			<AnimatePresence onExitComplete={() => trimRegion((n) => n + 1)}>
				{over?.kind === "menu" && (
					<DockMenu
						key={`menu:${over.key}`}
						label={menuLabel(over.target)}
						x={over.x}
						bottom={over.bottom}
						side={side}
						y={over.y}
						groups={menuGroups(over).filter((group) => group.length > 0)}
						borrowKeyboard={borrowKeyboard}
						onClose={closeMenu}
						onLayout={setOverRect}
					/>
				)}
				{over?.kind === "folder" && (
					<FolderStack
						key={`folder:${over.key}`}
						folderPath={over.extra.path}
						anchorX={over.x}
						bottom={over.bottom}
						side={side}
						anchorY={over.y}
						mono={dockIconStyle === "mono"}
						borrowKeyboard={borrowKeyboard}
						onClose={closeMenu}
						onError={showActionError}
						onLayout={setOverRect}
					/>
				)}
				{over?.kind === "group" && overGroup && (
					<FolderStack
						key={`group:${over.key}`}
						group={{
							name: overGroup.name,
							apps: overGroup.apps.map((path) => ({
								path,
								name: groupAppName(overGroup, path),
								icon: renderGroupApp(overGroup, path)
							})),
							onOpen: (path) => void openGroup({ ...overGroup, apps: [path] }),
							onOpenAll: () => void openGroup(overGroup),
							onRename: (name) => updateGroup({ ...overGroup, name })
						}}
						anchorX={over.x}
						bottom={over.bottom}
						side={side}
						anchorY={over.y}
						mono={dockIconStyle === "mono"}
						borrowKeyboard={borrowKeyboard}
						onClose={closeMenu}
						onError={showActionError}
						onLayout={setOverRect}
					/>
				)}
				{over?.kind === "workspaces" && (
					<WorkspacePicker
						key="workspaces"
						at={over}
						side={side}
						borrowKeyboard={borrowKeyboard}
						onClose={closeMenu}
						onLayout={setOverRect}
						onError={showActionError}
					/>
				)}
				{over?.kind === "flower" && (
					<Suspense key={`flower:${over.key}`}>
						<FlowerPicker
							name={over.app.name}
							path={over.app.executable ?? over.app.path}
							icon={imageOf(over.app).icon}
							tone={dockIconTone}
							choice={flowers[programKey(over.app.name)] ?? {}}
							onChange={(choice) => changeFlower(over.app, choice)}
							image={imageOf(over.app).custom}
							onImage={() => {
								closeMenu();
								pickIconFile(iconKeyOf(over.app));
							}}
							x={flowerAt ? flowerAt.left + 170 : over.x}
							bottom={(flowerAt ?? over).bottom}
							borrowKeyboard={borrowKeyboard}
							onClose={closeMenu}
							onLayout={setOverRect}
						/>
					</Suspense>
				)}
			</AnimatePresence>

			<input
				id="icon-file-input"
				type="file"
				accept=".png,.ico,.jpg,.jpeg,.bmp"
				style={{ display: "none" }}
				onChange={handleIconFileSelect}
			/>

			{showTrayPopup && trayTooltip && trayIds.includes(trayTooltip.id) && (
				<span
					className="tooltip tray-icon-tooltip"
					role="tooltip"
					style={{ left: trayTooltip.left, top: trayTooltip.top }}
				>
					{trayTooltip.name}
				</span>
			)}

			<AnimatePresence onExitComplete={() => trimRegion((n) => n + 1)}>
				{showTrayPopup && (
					<m.div
						{...POPUP_MOTION}
						ref={trayPopupRef}
						id="dock-tray-popup"
						className="add-app-popup tray-popup"
						role="dialog"
						aria-label={t("dock.tray.title")}
						tabIndex={-1}
						style={{
							left: popupBox(popupAt, trayWidth, 0).left,
							bottom: trayBottom,
							width: trayWidth,
							// Room for the name over its first row.
							maxHeight: viewportHeight - trayBottom - 46
						}}
						onClick={(event) => event.stopPropagation()}
					>
						<div
							className="tray-popup-grid"
							style={{ gridTemplateColumns: `repeat(${trayColumns}, minmax(0, 1fr))` }}
						>
							{hiddenTrayApps.flatMap((app) =>
								app.tray_ids.map((trayId, index) => {
									const name = trayIconLabel(app, index);
									const fallbackIds = trayInteractionIds(app, trayId);
									return (
										<button
											key={trayId}
											type="button"
											className="tray-popup-icon"
											onMouseEnter={(event) => {
												const rect = event.currentTarget.getBoundingClientRect();
												setTrayTooltip({
													id: trayId,
													name,
													left: rect.left + rect.width / 2,
													top: rect.top - 36
												});
											}}
											onMouseLeave={() => setTrayTooltip(null)}
											onBlur={() => setTrayTooltip(null)}
											aria-label={
												app.tray_ids.length > 1
													? t("dock.tray.iconLabel", { name, index: index + 1 })
													: name
											}
											onClick={() => {
												closePopup();
												void activateTrayApp(fallbackIds).catch(showActionError);
											}}
											onContextMenu={(event) => {
												event.preventDefault();
												event.stopPropagation();
												void openTrayMenu(fallbackIds);
											}}
										>
											{iconsRef.current[dockIconKey(app, isBrowserHost(app.path))] ? (
												<img
													src={iconsRef.current[dockIconKey(app, isBrowserHost(app.path))]}
													alt=""
													draggable={false}
												/>
											) : (
												<span className="popup-app-initial">{app.name[0]}</span>
											)}
										</button>
									);
								})
							)}
						</div>
						{hiddenTrayApps.length === 0 && (
							<p className="popup-empty" role="status">
								{t("dock.tray.empty")}
							</p>
						)}
					</m.div>
				)}
			</AnimatePresence>

			<AnimatePresence onExitComplete={() => trimRegion((n) => n + 1)}>
				{showAddPopup && (
					<AddAppPopup
						containerRef={popupRef}
						onClose={closePopup}
						onAdd={(app) => void pinRunningApp(app)}
						onRemove={(pin) => updatePins((pinsRef.current ?? []).filter((other) => other !== pin))}
						runningApps={activeApps}
						pinned={pinnedApps}
						at={addAt}
						flower={(app, icon) => {
							const look = lookOf(app);
							return look && <BloomBadge look={look} icon={icon} tone={dockIconTone} />;
						}}
					/>
				)}
			</AnimatePresence>

			<AnimatePresence>
				{toast && (
					<m.div
						className={`dock-toast${toast.action ? " has-action" : ""}`}
						role="status"
						initial={{ opacity: 0, y: 10 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: 10 }}
						transition={{ duration: 0.2 }}
					>
						{toast.text}
						{toast.action && (
							<button type="button" onClick={toast.action}>
								{toast.label ?? t("ui.dock.removeFromDock")}
							</button>
						)}
					</m.div>
				)}
			</AnimatePresence>
		</div>
	);
});

function AddAppPopup({
	onClose,
	onAdd,
	onRemove,
	containerRef,
	runningApps,
	pinned,
	at,
	flower
}: {
	onClose: () => void;
	onAdd: (app: AppInfo) => void;
	/** Takes out one of `pinned`. */
	onRemove: (pin: AppInfo) => void;
	containerRef: React.RefObject<HTMLDivElement | null>;
	runningApps: AppInfo[];
	pinned: AppInfo[];
	/** Over the middle of the bar, unless it says `left`. */
	at: { left?: number; bottom: number };
	/** Its Bloom flower, if the Dock would show it as one. */
	flower: (app: AppInfo, icon?: string) => React.ReactNode;
}) {
	const { locale } = useTranslation();
	const [apps, setApps] = useState<AppInfo[]>([]);
	const [search, setSearch] = useState("");
	const [loading, setLoading] = useState(true);
	const [listIcons, setListIcons] = useState<Record<string, string>>({});
	const [selectedIndex, setSelectedIndex] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);
	const mountedRef = useRef(false);

	useEffect(() => {
		// The dock window is WS_EX_NOACTIVATE: DOM focus alone cannot receive
		// typing, so the window is focused first.
		getCurrentWebviewWindow()
			.setFocus()
			.catch(console.error)
			.finally(() => inputRef.current?.focus());
	}, []);

	// Reset selection when search changes
	useEffect(() => {
		setSelectedIndex(0);
	}, [search]);

	// What was pinned with this popup stays in the list, with a check that takes it back.
	const pinnedBefore = useRef(pinned);
	const isPinned = (app: AppInfo) => pinned.some((p) => isSameApp(p, app));
	const justPinned = (app: AppInfo) =>
		pinned.find(
			(p) => isSameApp(p, app) && !pinnedBefore.current.some((before) => isSameApp(before, p))
		);
	const toggle = (app: AppInfo) => {
		const pin = justPinned(app);
		if (pin) onRemove(pin);
		else if (!isPinned(app)) onAdd(app);
	};

	// Running, unpinned apps — already in memory, so the default view is
	// instant and relevant instead of the first 20 alphabetical installs.
	// Pinned matching is fuzzy: a pinned .lnk and its running .exe are the
	// same app and must not show up as pinnable again.
	const runningSuggestions = useMemo(
		() => runningApps.filter((a) => a.path !== "start" && (!isPinned(a) || justPinned(a))),
		[runningApps, pinned]
	);

	const sections = useMemo(() => {
		const s = plain(search).trim();
		// No query: running apps first, then the full installed list.
		// Already-pinned entries are excluded; backend filters helper junk
		// (uninstallers, help/readme entries) out of the scan itself.
		if (!s) {
			const runningIds = new Set(runningSuggestions.map((a) => itemKey(a)));
			const rest = apps.filter(
				(a) => a.path !== "start" && (!isPinned(a) || justPinned(a)) && !runningIds.has(itemKey(a))
			);
			const out: { title: string | null; items: AppInfo[] }[] = [];
			if (runningSuggestions.length > 0)
				out.push({ title: t("dock.addApp.running"), items: runningSuggestions });
			if (rest.length > 0) out.push({ title: t("dock.addApp.allApps"), items: rest });
			return out;
		}
		const starts: AppInfo[] = [];
		const contains: AppInfo[] = [];
		for (const a of apps) {
			// Search covers everything, including pinned — unlike the browse
			// view, which skips what's already on the dock.
			if (a.path === "start") continue;
			const n = plain(a.name);
			if (n.startsWith(s)) starts.push(a);
			else if (n.includes(s)) contains.push(a);
		}
		const byName = (x: AppInfo, y: AppInfo) => x.name.localeCompare(y.name);
		starts.sort(byName);
		contains.sort(byName);
		return [{ title: null, items: [...starts, ...contains] }];
	}, [apps, search, pinned, runningSuggestions, locale]);

	// Flat selectable list; section headers are not selectable.
	const flat = useMemo(() => sections.flatMap((s) => s.items), [sections]);
	const flatIndex = useMemo(() => new Map(flat.map((a, i) => [a, i])), [flat]);

	// Keep selection in range as results narrow.
	useEffect(() => {
		setSelectedIndex((i) => Math.min(i, Math.max(0, flat.length - 1)));
	}, [flat.length]);

	// Scroll selected item into view on keyboard nav only — never on mount,
	// where it yanks the freshly-opened list and reads as jitter.
	useEffect(() => {
		if (!mountedRef.current) {
			mountedRef.current = true;
			return;
		}
		document.getElementById(`dock-app-${selectedIndex}`)?.scrollIntoView({ block: "nearest" });
	}, [selectedIndex]);

	useEffect(() => {
		const load = async () => {
			try {
				const res = await invoke<AppInfo[]>("get_installed_apps");
				if (!disposed) setApps(res.sort((a, b) => a.name.localeCompare(b.name)));
			} catch (error) {
				console.error("Failed to list installed apps:", error);
			} finally {
				if (!disposed) setLoading(false);
			}
		};
		let disposed = false;
		void load();
		// Apps installed since the list was made (a web app just installed from
		// the browser) appear once a fresh scan finishes.
		invoke("refresh_installed_apps").catch(() => {});
		const unlisten = listen("installed-apps-updated", () => void load());
		return () => {
			disposed = true;
			unlisten.then((f) => f());
		};
	}, []);

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				onClose();
				return;
			}
			if (e.key === "ArrowDown") {
				e.preventDefault();
				setSelectedIndex((i) => Math.min(i + 1, flat.length - 1));
			} else if (e.key === "ArrowUp") {
				e.preventDefault();
				setSelectedIndex((i) => Math.max(i - 1, 0));
			} else if (e.key === "Enter") {
				// Its own button clicks itself.
				if (e.target instanceof HTMLButtonElement) return;
				e.preventDefault();
				const target = flat[selectedIndex];
				if (target && !e.repeat) toggle(target);
			}
		};
		const handleMouseDown = (e: MouseEvent) => {
			const popup = containerRef.current;
			if (popup && !popup.contains(e.target as Node)) {
				onClose();
			}
		};
		const handleBlur = () => onClose();
		window.addEventListener("keydown", handleKeyDown);
		window.addEventListener("blur", handleBlur);
		document.addEventListener("mousedown", handleMouseDown, true);
		return () => {
			window.removeEventListener("keydown", handleKeyDown);
			window.removeEventListener("blur", handleBlur);
			document.removeEventListener("mousedown", handleMouseDown, true);
		};
	}, [onClose, containerRef, flat, selectedIndex, onAdd, pinned]);

	const fetchedPathsRef = useRef<Set<string>>(new Set());
	const activeRef = useRef(true);

	useEffect(() => {
		activeRef.current = true;
		return () => {
			activeRef.current = false;
			fetchedPathsRef.current.clear();
		};
	}, []);

	// Fetch visible icons in parallel batches and commit each batch at once.
	// Row and icon boxes are fixed-size and images fade in via onLoad, so late
	// icons never move layout.
	const fetchIconsForPaths = useCallback((paths: string[]) => {
		const toFetch = paths.filter((p) => {
			if (fetchedPathsRef.current.has(p)) return false;
			fetchedPathsRef.current.add(p);
			return true;
		});
		if (toFetch.length === 0) return;

		const BATCH_SIZE = 25;
		void (async () => {
			for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
				if (!activeRef.current) return;
				const chunk = toFetch.slice(i, i + BATCH_SIZE);
				const pairs = await Promise.all(
					chunk.map(async (path) => {
						try {
							const icon = await invoke<string | null>("get_app_icon", { path });
							return [path, icon] as const;
						} catch (err) {
							console.error(err);
							return [path, null] as const;
						}
					})
				);
				if (!activeRef.current) return;
				const batch: Record<string, string> = {};
				for (const [path, icon] of pairs) if (icon) batch[path] = icon;
				if (Object.keys(batch).length > 0) {
					setListIcons((prev) => ({ ...prev, ...batch }));
				}
			}
		})();
	}, []);

	useEffect(() => {
		if (loading || flat.length === 0) return;
		// Eagerly fetch the first screenful so icons don't wait for the open animation.
		fetchIconsForPaths(flat.slice(0, 25).map((a) => a.path));

		const root = listRef.current;
		if (!root) return;

		const observer = new IntersectionObserver(
			(entries) => {
				const visiblePaths: string[] = [];
				for (const entry of entries) {
					if (!entry.isIntersecting) continue;
					const path = entry.target.getAttribute("data-app-path");
					if (path) visiblePaths.push(path);
					observer.unobserve(entry.target);
				}
				if (visiblePaths.length > 0) fetchIconsForPaths(visiblePaths);
			},
			{ root, rootMargin: "250px 0px" }
		);

		const rows = root.querySelectorAll<HTMLElement>("[data-app-path]");
		for (const row of rows) {
			const path = row.getAttribute("data-app-path");
			if (path && !fetchedPathsRef.current.has(path)) {
				observer.observe(row);
			}
		}

		return () => observer.disconnect();
	}, [flat, loading, fetchIconsForPaths]);

	return (
		<m.div
			{...POPUP_MOTION}
			ref={containerRef}
			className="add-app-popup"
			role="dialog"
			aria-label={t("dock.menu.addApp")}
			style={{ ...at, maxHeight: window.innerHeight - at.bottom - 8 }}
			onClick={(e) => e.stopPropagation()}
		>
			<div className="popup-search-row">
				<Search size={14} strokeWidth={2} aria-hidden="true" />
				<input
					ref={inputRef}
					type="text"
					className="popup-search-input"
					role="combobox"
					aria-expanded="true"
					aria-controls="dock-app-list"
					aria-activedescendant={flat.length ? `dock-app-${selectedIndex}` : undefined}
					placeholder={t("dock.addApp.searchPlaceholder")}
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					onMouseDown={() => {
						void getCurrentWebviewWindow().setFocus().catch(console.error);
					}}
				/>
			</div>
			<div id="dock-app-list" role="listbox" className="popup-apps-scroll" ref={listRef}>
				{loading ? (
					<div aria-hidden>
						{Array.from({ length: 8 }, (_, i) => (
							<div className="popup-app-row popup-skeleton-row" key={i}>
								<div className="popup-app-icon popup-skeleton-box" />
								<div className="popup-skeleton-line" />
							</div>
						))}
					</div>
				) : flat.length > 0 ? (
					sections.map((sec) => (
						<div key={sec.title ?? "all"} role="group" aria-label={sec.title ?? undefined}>
							{sec.title && <div className="popup-section-label">{sec.title}</div>}
							{sec.items.map((app) => {
								const gi = flatIndex.get(app) ?? 0;
								const icon = listIcons[app.path];
								const alreadyPinned = isPinned(app);
								return (
									<div
										key={`${app.path}::${app.name}`}
										id={`dock-app-${gi}`}
										role="option"
										aria-selected={gi === selectedIndex}
										data-app-path={app.path}
										className={`popup-app-row${gi === selectedIndex ? " selected" : ""}${alreadyPinned ? " is-pinned" : ""}`}
										// The second click of a double click would take it back.
										onClick={(e) => e.detail < 2 && toggle(app)}
										onMouseEnter={() => setSelectedIndex(gi)}
									>
										<div className="popup-app-icon">
											{flower(app, icon) ||
												(icon ? (
													<img
														key={icon}
														src={icon}
														alt=""
														draggable={false}
														style={{ opacity: 0 }}
														onLoad={(e) => {
															e.currentTarget.style.opacity = "1";
														}}
													/>
												) : (
													<span className="popup-app-initial">{app.name[0]}</span>
												))}
										</div>
										<span className="popup-app-name">{app.name}</span>
										{alreadyPinned ? (
											<Check
												size={15}
												strokeWidth={2.25}
												className={`popup-app-pin${justPinned(app) ? " is-new" : ""}`}
												role="img"
												aria-label={t("wire3c.dock.pinned")}
											/>
										) : (
											<Plus size={15} strokeWidth={2} className="popup-app-pin" />
										)}
									</div>
								);
							})}
						</div>
					))
				) : (
					<div className="popup-empty">
						{search.trim() ? t("dock.addApp.noResults") : t("dock.addApp.emptyHint")}
					</div>
				)}
			</div>
			<button type="button" className="popup-done" onClick={onClose}>
				{t("notch.reminders.done")}
			</button>
		</m.div>
	);
}

export default Dock;
