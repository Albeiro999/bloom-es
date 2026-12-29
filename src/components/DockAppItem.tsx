import { AnimatePresence, m } from "framer-motion";
import { Volume2, VolumeX } from "lucide-react";
import { memo, useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import type { BloomLook } from "../bloomIcons/match";
import type { AppInfo } from "../dockApps";
import { formatBadge } from "../dockBadges";
import { shiftInside } from "../dockGeometry";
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
export function DockName({ name }: { name: string }) {
	return (
		<div ref={keepInside} className="tooltip">
			{name}
		</div>
	);
}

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

/** What an icon asks of the Dock. Always the same object. */
export interface DockItemActions {
	press: (e: PointerEvent<HTMLElement>, app: AppInfo) => void;
	click: (e: MouseEvent<HTMLElement>, app: AppInfo) => void;
	auxClick: (e: MouseEvent, app: AppInfo) => void;
	menu: (e: MouseEvent<HTMLElement>, app: AppInfo) => void;
	hover: (key: string | null) => void;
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
	/** The pointer rests on it and nothing covers its name. */
	named: boolean;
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

/** A hop under gravity: slows down on the way up, speeds up on the way down. */
const HOP: Keyframe[] = [
	{ transform: "translateY(0)", easing: "cubic-bezier(0.333, 0.667, 0.667, 1)" },
	{ transform: "translateY(-13px)", easing: "cubic-bezier(0.333, 0, 0.667, 0.333)" },
	{ transform: "translateY(0)" }
];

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
	named,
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
	const iconRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!launching || reducedMotion()) return;
		const icon = iconRef.current!;
		const hop = icon.animate(HOP, { duration: 620, iterations: Infinity });
		return () => {
			// It lands from wherever it was.
			const from = getComputedStyle(icon).transform;
			hop.cancel();
			icon.animate({ transform: [from, getComputedStyle(icon).transform] }, 160);
		};
	}, [launching]);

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
			onPointerDown={(e) => actions.press(e, app)}
			onContextMenu={(e) => actions.menu(e, app)}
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
						name={app.name}
						icon={face()}
						onPick={actions.pickWindow}
						onClose={actions.closeWindow}
						onPeek={actions.peekWindow}
						onSnap={actions.snapWindow}
					/>
				)}
			</AnimatePresence>
			{(named || note) && <DockName name={note ?? app.name} />}
			<div ref={iconRef} className="dock-icon">
				{face(launching)}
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
			{dots && <WindowDots count={app.all_hwnds?.length ?? 1} background={app.is_background} />}
		</m.div>
	);
});
