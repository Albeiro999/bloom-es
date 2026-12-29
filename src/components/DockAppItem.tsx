import { AnimatePresence, m } from "framer-motion";
import { Volume2, VolumeX } from "lucide-react";
import {
	memo,
	useEffect,
	useRef,
	type CSSProperties,
	type MouseEvent,
	type PointerEvent
} from "react";
import { useIconColors } from "../bloomIcons/iconColors";
import type { BloomLook } from "../bloomIcons/match";
import type { AppInfo } from "../dockApps";
import { formatBadge } from "../dockBadges";
import { shiftInside, type DockSide } from "../dockGeometry";
import { useIsDockItemHovered } from "../dockHoverStore";
import type { BloomIconTone } from "../dockIconStyle";
import { sessionsOf } from "../dockWheel";
import { reducedMotion } from "../hooks/useFlip";
import { t, tCount, useTranslation } from "../i18n";
import { BloomBadge } from "./BloomBadge";
import { DockPreview, type PreviewWindow, type SnapPreset } from "./DockPreview";

/** `bloom-dock-scale`: what the Dock's size is, on top of the one of all Bloom. */
export function parseDockScale(raw: unknown): number {
	const scale = parseFloat(String(raw));
	return Number.isFinite(scale) ? Math.min(2, Math.max(0.5, scale)) : 1;
}

/** How far a pinned icon goes up to leave the Dock, in px, and how much less keeps it up. */
const LIFT_PX = 70;
const LIFT_SLACK_PX = 12;

/** Whether an icon dragged this far from its place would be unpinned. */
export function liftsOff(lifted: boolean, offset: { x: number; y: number }): boolean {
	const rise = -offset.y + (lifted ? LIFT_SLACK_PX : 0);
	return rise > LIFT_PX && rise > Math.abs(offset.x);
}

/** The pins with one of `before` back where it was: after the nearest one that is still there. */
export function restorePin<T>(pins: T[], before: T[], pin: T, keyOf: (pin: T) => string): T[] {
	const keys = pins.map(keyOf);
	if (keys.includes(keyOf(pin))) return pins;
	let at = 0;
	for (let i = before.indexOf(pin) - 1; i >= 0 && !at; i--) at = keys.indexOf(keyOf(before[i])) + 1;
	return [...pins.slice(0, at), pin, ...pins.slice(at)];
}

/** What get_audio_meters tells of a process. */
export interface AudioMeter {
	pid: number;
	/** Full path of its program, or empty. */
	exe: string;
	peak: number;
	muted: boolean;
}

export interface AppSound {
	muted: boolean;
	pids: number[];
}

/** A pause in a song or between two words is not silence. */
const QUIET_MS = 2000;

/** Notes in `heard` when each process last made a sound, and forgets the ones that ended. */
export function hear(heard: Map<number, number>, meters: AudioMeter[], now: number) {
	for (const pid of heard.keys()) if (!meters.some((m) => m.pid === pid)) heard.delete(pid);
	for (const { pid, peak } of meters) if (peak > 0.01) heard.set(pid, now);
}

/** The sound of a program that is playing or muted; null if there is nothing to say. */
export function soundOf(
	app: Pick<AppInfo, "path" | "icon_path" | "executable">,
	meters: AudioMeter[],
	heard: ReadonlyMap<number, number>,
	now: number
): AppSound | null {
	const own = sessionsOf(
		app,
		meters.map((meter) => ({ ...meter, process_path: meter.exe || null }))
	);
	if (!own.length) return null;
	const muted = own.every((meter) => meter.muted);
	const plays = own.some(({ pid }) => now - (heard.get(pid) ?? -Infinity) < QUIET_MS);
	return muted || plays ? { muted, pids: own.map(({ pid }) => pid) } : null;
}

/** Which of a program's windows are minimized. It comes with the list of programs. */
export type WindowedApp = AppInfo & { minimized_hwnds?: number[] };

/** One icon of the bar: a program, or one of its windows when they go apart. */
export interface DockButton {
	/** The program's identity. From its second window on, with the window's. */
	id: string;
	app: WindowedApp;
	/** Another window of the program before it: it is not dragged. */
	more: boolean;
}

/** A program as one button, or as one for each of its windows (`apart`), in the order they
 * were opened: the list comes by last used, and they would change places at every click. */
export function windowButtons(app: WindowedApp, id: string, apart: boolean): DockButton[] {
	const windows = app.all_hwnds ?? [];
	if (!apart || app.is_background || windows.length < 2) return [{ id, app, more: false }];
	return [...windows]
		.sort(([a], [b]) => a - b)
		.map(([hwnd, title], i) => ({
			id: i ? `${id}#${hwnd}` : id,
			app: { ...app, hwnd, all_hwnds: [[hwnd, title]] },
			more: i > 0
		}));
}

/** Whether every window of it is minimized. */
export function isMinimized({ all_hwnds, hwnd, minimized_hwnds }: WindowedApp): boolean {
	const windows = all_hwnds?.map(([own]) => own) ?? (hwnd ? [hwnd] : []);
	return windows.length > 0 && windows.every((own) => minimized_hwnds?.includes(own));
}

/** `bloom-dock-separators`: the ids of the icons with a line after them. */
export function parseSeparators(raw: unknown): string[] {
	try {
		const list: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
		return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
	} catch {
		return [];
	}
}

// ── Progress ──

/** The percentage that a title tells ("45% - file.zip", "Copying (45%)"), if any. */
export function titlePercent(title: string): number | null {
	const percent = Number(/(?:^|[^\d.,])(\d{1,3})(?:[.,]\d+)?\s?%/.exec(title)?.[1] ?? NaN);
	return percent <= 100 ? percent : null;
}

export interface TitleProgress {
	/** The title without its numbers: with another one, it is about something else. */
	about: string;
	percent: number;
	moves: boolean;
}

/** Notes what the titles tell now. One counts as progress once it has gone up: "50% off"
 * stays where it is. */
export function noteTitles(seen: Map<number, TitleProgress>, titles: [number, string][]) {
	for (const hwnd of seen.keys()) if (!titles.some(([open]) => open === hwnd)) seen.delete(hwnd);
	for (const [hwnd, title] of titles) {
		const percent = titlePercent(title);
		if (percent === null || percent === 100) {
			seen.delete(hwnd);
			continue;
		}
		const about = title.replace(/[\d.,]+/g, "");
		const before = seen.get(hwnd);
		const same = before?.about === about;
		seen.set(hwnd, {
			about,
			percent,
			moves: same && (before.moves || percent > before.percent)
		});
	}
}

const FIREFOX = /(^|[\\/])(firefox|librewolf|waterfox|floorp|zen)(\.exe)?$/i;
const CHROMIUM = /(^|[\\/])(chrome|msedge|brave|opera|vivaldi|arc|chromium|thorium)(\.exe)?$/i;
const EXPLORER = /(^|[\\/])explorer(\.exe)?$/i;

/** The open program a copy or a download is of. The file being written says which family of
 * browsers it is; with several of them open, the first one. */
export function transferOwner(
	{ id, kind }: { id: string; kind: "download" | "copy" },
	apps: AppInfo[]
): AppInfo | undefined {
	const file = kind === "copy" ? EXPLORER : /\.part$/i.test(id) ? FIREFOX : CHROMIUM;
	const own = apps.filter(
		(app) => app.is_running && [app.executable, app.path].some((path) => path && file.test(path))
	);
	// A web app runs from its browser's file, and does not go by its name.
	return own.find((app) => /edge|chrom|brave|opera|vivaldi|arc|thorium/i.test(app.name)) ?? own[0];
}

// ── While a program opens ──

export const LAUNCH_ANIMS = [
	"spring-hop",
	"bloom-unfold",
	"ripple-ring",
	"levitate",
	"specular-flash"
] as const;
export type LaunchAnim = (typeof LAUNCH_ANIMS)[number];
export const parseLaunchAnim = (raw: unknown): LaunchAnim =>
	LAUNCH_ANIMS.find((anim) => anim === raw) ?? "spring-hop";

/** One turn of what an icon does while its program opens. Only transforms and opacity. With
 * the ring and the flash it is the light over the icon that moves. */
export function launchMotion(
	anim: LaunchAnim,
	side: DockSide,
	still: boolean
): { frames: Keyframe[]; ms: number } {
	if (still) return { frames: [{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }], ms: 1400 };
	/** Away from the edge of the screen. */
	const out = (px: number) =>
		side === "bottom" ? `translateY(${-px}px)` : `translateX(${side === "left" ? px : -px}px)`;
	switch (anim) {
		case "bloom-unfold":
			return {
				frames: [
					{ transform: "scale(0.55) rotate(-24deg)", opacity: 0.4 },
					{ transform: "scale(1.1) rotate(4deg)", opacity: 1, offset: 0.5 },
					{ transform: "scale(1) rotate(0deg)", opacity: 1, offset: 0.7 },
					{ transform: "scale(1) rotate(0deg)", opacity: 1 }
				],
				ms: 1300
			};
		case "ripple-ring":
			return {
				frames: [
					{ transform: "scale(0.75)", opacity: 0.85 },
					{ transform: "scale(1.7)", opacity: 0 }
				],
				ms: 1100
			};
		case "levitate":
			return {
				frames: [
					{ transform: out(0), easing: "ease-in-out" },
					{ transform: out(7), easing: "ease-in-out" },
					{ transform: out(0) }
				],
				ms: 1500
			};
		case "specular-flash":
			return {
				frames: [
					{ transform: "translateX(-140%) skewX(-18deg)", easing: "ease-in-out" },
					{ transform: "translateX(140%) skewX(-18deg)", offset: 0.6 },
					{ transform: "translateX(140%) skewX(-18deg)" }
				],
				ms: 1400
			};
		default:
			// A hop under gravity: slows down on the way up, speeds up on the way down.
			return {
				frames: [
					{ transform: out(0), easing: "cubic-bezier(0.333, 0.667, 0.667, 1)" },
					{ transform: out(13), easing: "cubic-bezier(0.333, 0, 0.667, 0.333)" },
					{ transform: out(0) }
				],
				ms: 620
			};
	}
}

// Stable, or Framer Motion would start them again on every draw.
const ENTER = { opacity: 0, scale: 0 };
const ENTERED = { opacity: 1, scale: 1 };
const ENTRY = {
	opacity: { duration: 0.15, delay: 0.15 },
	scale: { type: "spring" as const, stiffness: 400, damping: 25, delay: 0.15 }
};

/** The name of an icon near the end of the bar stays inside the window. */
const keepInside = (name: HTMLElement | null) => {
	if (name) name.style.left = `calc(50% + ${shiftInside(name)}px)`;
};

/** The name of the icon under the pointer. */
export function DockName({ name, side }: { name: string; side: DockSide }) {
	return (
		<div ref={side === "bottom" ? keepInside : undefined} className="tooltip">
			{name}
		</div>
	);
}

/** The same, for the icons that the Dock draws itself. */
export const DockItemName = ({ id, name, side }: { id: string; name: string; side: DockSide }) =>
	useIsDockItemHovered(id) && <DockName name={name} side={side} />;

/** One dot per open window, capped at three. */
function WindowDots({ count, background }: { count: number; background?: boolean }) {
	return (
		<div
			className="window-dots"
			role="img"
			aria-label={
				background ? t("ui.dock.runningInBackground") : tCount("ui.dock.countOpenWindows", count)
			}
		>
			{Array.from({ length: background ? 1 : Math.min(Math.max(count, 1), 3) }, (_, i) => (
				<div key={i} className={`active-indicator${background ? " background-indicator" : ""}`} />
			))}
		</div>
	);
}

/** A program's icon in the chosen style: its image, its Bloom flower or its initial. */
const AppFace = memo(function AppFace({
	name,
	icon,
	bloom,
	look,
	tone,
	spin
}: {
	name: string;
	icon?: string;
	/** Bloom itself: its icon keeps its colors. */
	bloom: boolean;
	/** Its flower, in the Bloom style. */
	look: BloomLook | null;
	tone: BloomIconTone;
	spin?: boolean;
}) {
	if (look) return <BloomBadge look={look} icon={icon} tone={tone} label={name} spin={spin} />;
	if (!icon)
		return (
			<div className="fallback-icon" role="img" aria-label={name}>
				{name[0]}
			</div>
		);
	return (
		<img
			src={icon}
			alt={name}
			className={
				icon === "/bloom-settings-sliders.png"
					? "bloom-settings-icon"
					: bloom
						? "bloom-icon-img"
						: ""
			}
			draggable={false}
		/>
	);
});

/** A light behind the icon, of its own color. */
function Aura({ icon, look }: { icon?: string; look: BloomLook | null }) {
	const petals = look?.app?.colors ?? (look?.app === null ? look.colors : undefined);
	const own = useIconColors(petals ? null : icon);
	const color = petals?.[0] ?? own?.[0];
	return color ? (
		<span className="dock-aura" style={{ "--aura": color } as CSSProperties} />
	) : null;
}

/** How far a copy, a download or what its window says has got: around a flower, under any
 * other icon. Without a percentage it goes round. */
function Progress({ percent, ring }: { percent: number | null; ring: boolean }) {
	const props = {
		role: "progressbar",
		"aria-valuemin": 0,
		"aria-valuemax": 100,
		"aria-valuenow": percent ?? undefined
	};
	const busy = percent === null ? " is-busy" : "";
	return ring ? (
		<svg className={`dock-progress-ring${busy}`} viewBox="0 0 40 40" {...props}>
			<circle cx="20" cy="20" r="18" pathLength="100" />
			<circle cx="20" cy="20" r="18" pathLength="100" strokeDashoffset={100 - (percent ?? 25)} />
		</svg>
	) : (
		<span className={`dock-progress-bar${busy}`} {...props}>
			<span style={{ transform: percent === null ? undefined : `scaleX(${percent / 100})` }} />
		</span>
	);
}

/** What an icon asks of the Dock. Always the same object. */
export interface DockItemActions {
	press: (e: PointerEvent<HTMLElement>, app: AppInfo) => void;
	click: (e: MouseEvent<HTMLElement>, app: AppInfo) => void;
	auxClick: (e: MouseEvent, app: AppInfo) => void;
	menu: (e: MouseEvent<HTMLElement>, app: AppInfo, id: string) => void;
	hover: (id: string | null) => void;
	pickWindow: (hwnd: number) => void;
	closeWindow: (hwnd: number) => void;
	/** Shows a window at real size, or stops with null. */
	peekWindow: (hwnd: number | null) => void;
	snapWindow: (hwnd: number, preset: SnapPreset) => void;
	/** Mutes the program, or lets it sound again. */
	toggleSound: (app: AppInfo) => void;
}

interface DockAppItemProps {
	app: AppInfo;
	/** Its identity in the Dock. */
	id: string;
	icon?: string;
	bloom: boolean;
	look: BloomLook | null;
	tone: BloomIconTone;
	/** What marks it: in front, about to receive what is dropped… */
	marks: string;
	front: boolean;
	/** Something of its own is open over the bar. */
	raised: boolean;
	launching: boolean;
	launchAnim: LaunchAnim;
	side: DockSide;
	/** Whether it can be dragged along the bar. */
	movable: boolean;
	/** What is written beside the icon. */
	text?: string;
	aura: boolean;
	/** How far something of it has got: null without a percentage, undefined for nothing. */
	progress?: number | null;
	/** Its open windows, while they are shown. */
	preview: PreviewWindow[] | null;
	/** Whether it says that it is running. */
	dots: boolean;
	badge: number;
	/** Whether it is playing, or was muted; nothing if it is quiet. */
	sound?: "playing" | "muted";
	/** What a screen reader says of it. */
	label: string;
	/** The one of the bar that Tab reaches. */
	tabbable: boolean;
	/** Shown in place of its name, for a moment. */
	note?: string;
	actions: DockItemActions;
}

/** A program of the Dock. Passing over the bar only draws the icons that change. */
export const DockAppItem = memo(function DockAppItem({
	app,
	id,
	icon,
	bloom,
	look,
	tone,
	marks,
	front,
	raised,
	launching,
	launchAnim,
	side,
	movable,
	text,
	aura,
	progress,
	preview,
	dots,
	badge,
	sound,
	label,
	tabbable,
	note,
	actions
}: DockAppItemProps) {
	useTranslation();
	const named = useIsDockItemHovered(id);
	const iconRef = useRef<HTMLDivElement>(null);
	/** What moves over the icon while its program opens, if it is not the icon. */
	const lightRef = useRef<HTMLSpanElement>(null);
	const light = launching && !reducedMotion() ? launchAnim : null;
	useEffect(() => {
		if (!launching) return;
		const icon = iconRef.current!;
		const { frames, ms } = launchMotion(launchAnim, side, reducedMotion());
		const turn = (lightRef.current ?? icon).animate(frames, { duration: ms, iterations: Infinity });
		return () => {
			// It lands from wherever it was.
			const { transform, opacity } = getComputedStyle(icon);
			turn.cancel();
			const rest = getComputedStyle(icon);
			icon.animate(
				{ transform: [transform, rest.transform], opacity: [opacity, rest.opacity] },
				160
			);
		};
	}, [launching, launchAnim, side]);

	const face = (spin?: boolean) => (
		<AppFace name={app.name} icon={icon} bloom={bloom} look={look} tone={tone} spin={spin} />
	);
	return (
		<m.div
			className={`dock-icon-wrapper${marks}${raised ? " is-raised" : ""}`}
			aria-current={front || undefined}
			data-dock-key={id}
			data-dock-nav={id}
			role="button"
			aria-label={label}
			tabIndex={tabbable ? 0 : -1}
			data-dock-pinned={app.is_pinned ? "" : undefined}
			initial={ENTER}
			animate={ENTERED}
			transition={ENTRY}
			onPointerDown={movable ? (e) => actions.press(e, app) : undefined}
			onContextMenu={(e) => actions.menu(e, app, id)}
			onMouseEnter={() => actions.hover(id)}
			onMouseLeave={() => actions.hover(null)}
			onMouseDown={(e) => {
				if (e.button === 1) e.preventDefault();
			}}
			onAuxClick={(e) => actions.auxClick(e, app)}
			onClick={(e) => actions.click(e, app)}
		>
			<AnimatePresence>
				{preview && (
					<DockPreview
						windows={preview}
						side={side}
						name={app.name}
						icon={face()}
						onPick={actions.pickWindow}
						onClose={actions.closeWindow}
						onPeek={actions.peekWindow}
						onSnap={actions.snapWindow}
					/>
				)}
			</AnimatePresence>
			{(named || note) && <DockName name={note ?? text ?? app.name} side={side} />}
			<span className="dock-reach" />
			<div ref={iconRef} className="dock-icon">
				{aura && <Aura icon={icon} look={look} />}
				{face(launching)}
				{light === "ripple-ring" && <span ref={lightRef} className="dock-launch-ring" />}
				{light === "specular-flash" && (
					<span className="dock-launch-flash">
						<span ref={lightRef} />
					</span>
				)}
				{progress !== undefined && <Progress percent={progress} ring={!!look} />}
				<AnimatePresence>
					{badge > 0 && (
						<m.span
							className="dock-badge"
							role="img"
							aria-label={tCount("dock.badge.unread", badge)}
							initial={{ opacity: 0, scale: 0.4 }}
							animate={{ opacity: 1, scale: 1 }}
							exit={{ opacity: 0, scale: 0.4, transition: { duration: 0.11 } }}
							transition={{ type: "spring", stiffness: 520, damping: 24 }}
						>
							{formatBadge(badge)}
						</m.span>
					)}
				</AnimatePresence>
				{sound && (
					<button
						type="button"
						className={`dock-sound${sound === "muted" ? " is-muted" : ""}`}
						// The bar has one stop per icon: with the keyboard, it is in its menu.
						tabIndex={-1}
						aria-label={
							sound === "muted"
								? t("wire3c.dock.unmuteApp", { name: app.name })
								: t("wire3c.dock.muteApp", { name: app.name })
						}
						// Neither the start of a drag nor a click on the program.
						onPointerDown={(e) => e.stopPropagation()}
						onClick={(e) => {
							e.stopPropagation();
							actions.toggleSound(app);
						}}
					>
						{sound === "muted" ? <VolumeX /> : <Volume2 />}
					</button>
				)}
			</div>
			{text && <span className="dock-label">{text}</span>}
			{dots && <WindowDots count={app.all_hwnds?.length ?? 1} background={app.is_background} />}
		</m.div>
	);
});
