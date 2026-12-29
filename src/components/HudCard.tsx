import {
	useEffect,
	useId,
	useRef,
	useState,
	type CSSProperties,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	type Ref
} from "react";
import { useFlag } from "../hooks/useFlag";
import {
	DOTS,
	LEVEL_SHAPE,
	heatAt,
	hudLook,
	isFloating,
	levelAt,
	meterLevel,
	pillLift,
	shellSize,
	type HudEdge,
	type HudLayoutId,
	type HudLook,
	type HudMeter,
	type LevelShape
} from "../hudLayout";
import { wheelSteps, type HudSide } from "../hudSide";
import { t, useTranslation } from "../i18n";
import { MixerIcon } from "../icons";
import { motionReduced } from "../motion";
import { EdgeSurface } from "./EdgeSurface";
import { Presence, type Leave } from "./Presence";
import "./HudCard.css";

/** How the bar looks while something pushes against one of its ends: 0 at rest, 1 at the most. */
const pushed = (force: number, lying: boolean) => {
	const [thin, long] = [1 - force * 0.05, 1 + force * 0.035];
	return lying ? `scale(${long}, ${thin})` : `scale(${thin}, ${long})`;
};

/** The ring of the dial, open at the bottom, in a box of 100 by 100. */
const ARC = "M 20.3 79.7 A 42 42 0 1 1 79.7 79.7";

/** The level as a thin ring. Steps and dots are the same ring, seen through a mask. */
function Dial({ level, meter }: { level: number; meter: HudMeter }) {
	const mask = useId();
	const cut =
		meter === "steps-16"
			? { strokeDasharray: "4.7 1.65", strokeWidth: 7 }
			: meter === "dot-matrix"
				? { strokeDasharray: `0.01 ${100 / (DOTS.dial - 1) - 0.01}`, strokeWidth: 4 }
				: null;
	return (
		<svg className="hud-dial" viewBox="0 0 100 100" aria-hidden="true">
			{cut && (
				<mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
					<path
						d={ARC}
						pathLength={100}
						fill="none"
						stroke="#fff"
						strokeLinecap={meter === "dot-matrix" ? "round" : "butt"}
						{...cut}
					/>
				</mask>
			)}
			<g mask={cut ? `url(#${mask})` : undefined}>
				<path className="hud-arc" d={ARC} pathLength={100} />
				<path
					className="hud-arc is-filled"
					d={ARC}
					pathLength={100}
					style={{
						strokeDasharray: `${level} 200`,
						// A round end with no length would still leave its dot.
						opacity: level > 0 ? 1 : 0
					}}
				/>
			</g>
		</svg>
	);
}

interface LevelProps {
	shape?: LevelShape;
	meter?: HudMeter;
	/** 0 to 100, kept while it is muted. */
	percent: number;
	/** Shown as 0. */
	muted?: boolean;
	/** What it is the level of. */
	label: string;
	/** At the foot of the bar. */
	icon: ReactNode;
	/** `grabbed`: the level the pointer found, when it is dragging the bar. */
	onPercent: (percent: number, grabbed?: number) => void;
	/** Pressing the icon mutes or restores. Without it, the icon is part of the bar. */
	onToggleMute?: () => void;
	/** What goes under the bar. */
	children: ReactNode;
}

/** A level to drag, turn the wheel over or move with the arrow keys: a thick upright bar, or
 * what its shape says. */
function Level({
	shape = "bar",
	meter = "fluid",
	percent,
	muted = false,
	label,
	icon,
	onPercent,
	onToggleMute,
	children
}: LevelProps) {
	const level = muted ? 0 : percent;
	const silent = level === 0;
	const muteLabel = `${t(silent ? "overlay.volume.unmute" : "overlay.volume.mute")}: ${label}`;
	const lying = shape === "row";
	const told = meterLevel(meter, shape, level);
	// The icon is under the level as it goes up, unless the level is cut into pieces.
	const iconInside = shape === "bar" && (meter === "fluid" || meter === "thermal");
	const bar = useRef<HTMLDivElement>(null);
	const track = useRef<HTMLDivElement>(null);
	const press = useRef<{
		box: DOMRect;
		x: number;
		y: number;
		from: number;
		onIcon: boolean;
		moved: boolean;
	} | null>(null);
	const wheelRest = useRef(0);

	/** The end that stays in its place when the other one is pushed. */
	const anchor = (top: boolean) => {
		if (shape === "dial") return "50% 50%";
		if (lying) return top ? "0 50%" : "100% 50%";
		return top ? "50% 100%" : "50% 0";
	};

	/** The bar breathes once, away from the end that was reached. */
	const breathe = (top: boolean) => {
		if (motionReduced() || !bar.current) return;
		bar.current.style.transformOrigin = anchor(top);
		bar.current.animate(
			{ transform: ["none", shape === "dial" ? "scale(1.03)" : pushed(0.7, lying), "none"] },
			{ duration: 340, easing: "cubic-bezier(0.33, 1, 0.68, 1)" }
		);
	};

	const last = useRef(level);
	useEffect(() => {
		if (level === 100 && last.current < 100 && !press.current) breathe(true);
		last.current = level;
	}, [level]);

	const step = (by: number) => {
		// Turning up what is muted brings it back as it was, like the volume keys.
		if (muted && by > 0 && percent > 0) return onPercent(percent);
		const next = Math.min(100, Math.max(0, Math.round(level / 2) * 2 + by));
		if (next === level) breathe(by > 0);
		else onPercent(next);
	};

	const follow = (e: PointerEvent) => {
		const { box, from, moved } = press.current!;
		const wanted = levelAt(shape, box, e.clientX, e.clientY, moved ? level : undefined);
		// What reads 0% is 0, so its icon knows there is a level to bring back.
		const next = wanted < 0.5 ? 0 : Math.min(100, wanted);
		if (next !== level) onPercent(next, from);
		if (motionReduced() || !bar.current) return;
		// Past an end, the bar follows the pointer a little, like a rubber band.
		const past = Math.abs(wanted - next);
		bar.current.style.transformOrigin = anchor(wanted > 50);
		bar.current.style.transform = past ? pushed(1 - Math.exp(-past / 60), lying) : "";
	};

	const onKeyDown = (e: KeyboardEvent) => {
		const by = {
			ArrowUp: 2,
			ArrowRight: 2,
			ArrowDown: -2,
			ArrowLeft: -2,
			PageUp: 10,
			PageDown: -10,
			Home: -100,
			End: 100
		}[e.key];
		if (!by) return;
		e.preventDefault();
		step(by);
	};

	return (
		<div
			className={`hud-level is-${shape}`}
			data-meter={meter}
			style={{ "--hud-heat": heatAt(level) } as CSSProperties}
			onWheel={(e) => {
				const [steps, rest] = wheelSteps(wheelRest.current, e.deltaY);
				wheelRest.current = rest;
				if (steps) step(steps * 2);
			}}
			onPointerDown={(e) => {
				const target = e.target as Element;
				if (e.button !== 0 || !bar.current?.contains(target)) return;
				const onIcon = target.closest(".hud-toggle") !== null;
				press.current = {
					box: track.current!.getBoundingClientRect(),
					x: e.clientX,
					y: e.clientY,
					from: percent,
					onIcon,
					moved: false
				};
				e.currentTarget.setPointerCapture(e.pointerId);
				if (!onIcon) follow(e);
			}}
			onPointerMove={(e) => {
				const held = press.current;
				if (!held) return;
				if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 3) return;
				held.moved = true;
				bar.current!.dataset.held = "";
				follow(e);
			}}
			onPointerUp={() => {
				if (press.current?.onIcon && !press.current.moved) onToggleMute?.();
			}}
			onLostPointerCapture={() => {
				press.current = null;
				if (!bar.current) return;
				delete bar.current.dataset.held;
				const from = bar.current.style.transform;
				bar.current.style.transform = "";
				if (from) {
					bar.current.animate(
						{ transform: [from, "none"] },
						{ duration: 420, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" }
					);
				}
			}}
		>
			<div ref={bar} className="hud-bar">
				<div
					ref={track}
					className="hud-track"
					role="slider"
					tabIndex={0}
					aria-label={label}
					aria-orientation={lying ? "horizontal" : "vertical"}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={Math.round(level)}
					aria-valuetext={`${Math.round(level)}%`}
					onKeyDown={onKeyDown}
				>
					{shape === "dial" ? (
						<Dial level={told} meter={meter} />
					) : (
						<>
							<div className="hud-face">{iconInside && icon}</div>
							{/* The same face in the opposite colour, cut where the level is. */}
							<div
								className="hud-face is-filled"
								aria-hidden="true"
								style={{
									transform: lying ? `translateX(${told - 100}%)` : `translateY(${100 - told}%)`
								}}
							>
								<div
									className="hud-face"
									style={{
										transform: lying ? `translateX(${100 - told}%)` : `translateY(${told - 100}%)`
									}}
								>
									{iconInside && icon}
								</div>
							</div>
						</>
					)}
				</div>
				{!iconInside && <span className="hud-sign">{icon}</span>}
				{onToggleMute && (
					<button
						type="button"
						className="hud-toggle"
						aria-label={muteLabel}
						title={muteLabel}
						// The pointer is handled above, so a drag can start on the icon too.
						onClick={(e) => {
							if (e.detail === 0) onToggleMute();
						}}
					/>
				)}
			</div>
			{children}
		</div>
	);
}

/** A speaker that gains waves with the level; at 0 a cross takes their place. */
export function VolumeGlyph({ percent }: { percent: number }) {
	const waves = percent === 0 ? "mute" : percent < 34 ? 0 : percent < 67 ? 1 : 2;
	return (
		<svg className="hud-glyph" data-waves={waves} viewBox="0 0 24 24" aria-hidden="true">
			<g className="hud-glyph-speaker">
				<path
					fill="currentColor"
					d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"
				/>
				<path className="hud-glyph-wave" d="M16 9a5 5 0 0 1 0 6" />
				<path className="hud-glyph-wave" d="M19.364 18.364a9 9 0 0 0 0-12.728" />
				<path className="hud-glyph-cross" d="M22 9l-6 6M16 9l6 6" />
			</g>
		</svg>
	);
}

/** A sun whose rays grow and turn with the level. */
export function BrightnessGlyph({ percent }: { percent: number }) {
	return (
		<svg className="hud-glyph" viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="4.7" fill="currentColor" stroke="none" />
			<path
				className="hud-glyph-rays"
				style={{
					transform: `rotate(${percent * 0.9}deg) scale(${0.8 + percent * 0.002})`,
					opacity: 0.5 + percent * 0.005
				}}
				d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"
			/>
		</svg>
	);
}

interface HudCardProps {
	/** The screen edge the card comes out of. */
	side: HudSide;
	/** Its shape: `bloom-hud-layout`. */
	layout?: HudLayoutId;
	/** How it tells the level: `bloom-hud-meter`. */
	meter?: HudMeter;
	/** Where the horizontal capsule goes: `bloom-hud-edge`. */
	capsuleEdge?: HudEdge;
	/** The zoom it is drawn with, for the sharpness of its rim. */
	scale?: number;
	/** How far its slot is from the middle of the screen (`hudSlotOffsets`). */
	offset?: number;
	/** The pointer is using the card: `true` while it is pressed. */
	onHold?: (held: boolean) => void;
	/** Its way back into the edge (see Presence). */
	leave?: Leave;
	children: ReactNode;
}

/** The card itself: it slides out of the screen's edge and back into it, or floats near it. */
function HudCard({
	side,
	look,
	capsuleEdge = "bottom",
	scale = 1,
	offset = 0,
	onHold,
	leave,
	children
}: Omit<HudCardProps, "layout" | "meter"> & { look: HudLook }) {
	const pressed = useRef(false);
	const shine = useFlag("bloom-edge-shine-enabled", true);
	const pill = look === "horizontal-pill";
	return (
		<div
			{...leave}
			className={`hud-card hud-card--${side}`}
			data-look={look}
			data-edge={pill ? capsuleEdge : undefined}
			style={pill ? { [capsuleEdge]: 24 + pillLift(offset) } : { marginTop: offset }}
			onPointerDown={() => {
				if (!onHold) return;
				pressed.current = true;
				onHold(true);
				// It may be let go outside the card, or with its bar gone.
				const letGo = () => {
					window.removeEventListener("pointerup", letGo);
					window.removeEventListener("pointercancel", letGo);
					pressed.current = false;
					onHold(false);
				};
				window.addEventListener("pointerup", letGo);
				window.addEventListener("pointercancel", letGo);
			}}
			onPointerMove={(e) => {
				// Still pressed: the card may have gone and come back meanwhile.
				if (!e.buttons || pressed.current) onHold?.(e.buttons !== 0);
			}}
			onWheel={() => onHold?.(false)}
		>
			{look !== "hairline" && (
				<EdgeSurface
					edge={isFloating(look) ? "bottom" : side}
					closedBottom={isFloating(look)}
					reflective={shine}
					followPointer
					resolutionScale={scale}
				/>
			)}
			{children}
		</div>
	);
}

interface HudProps extends Omit<HudCardProps, "children"> {
	/** 0 to 100. */
	percent: number;
	onPercent: (percent: number, grabbed?: number) => void;
}

export function BrightnessHud({ percent, onPercent, layout, meter, ...card }: HudProps) {
	useTranslation();
	const look = hudLook(layout ?? "side-reflective");
	return (
		<HudCard {...card} look={look}>
			<div className="hud-shell" style={shellSize(look)}>
				<Level
					shape={LEVEL_SHAPE[look]}
					meter={meter}
					percent={percent}
					label={t("notch.commandCenter.brightness")}
					icon={<BrightnessGlyph percent={percent} />}
					onPercent={onPercent}
				>
					<span className="hud-number">{Math.round(percent)}%</span>
				</Level>
			</div>
		</HudCard>
	);
}

/** One program in the mixer. */
export interface MixerApp {
	id: number;
	name: string;
	/** 0 to 100, kept while it is muted. */
	percent: number;
	muted: boolean;
	icon: ReactNode;
}

// The panel has a column per program, up to four; then it adds rows.
const COLUMN = 42;
const MAX_COLUMNS = 4;
const PANEL_END = 6;
const panelWidth = (columns: number) => columns * COLUMN + PANEL_END;
/** The widest the mixer gets, for the overlay's window region. */
export const MIXER_MAX_WIDTH = panelWidth(MAX_COLUMNS);

/** True for a moment after `value` changes. */
function useJustChanged(value: number): boolean {
	const [changed, setChanged] = useState(false);
	const last = useRef(value);
	useEffect(() => {
		if (last.current === value) return;
		last.current = value;
		setChanged(true);
		const timer = setTimeout(() => setChanged(false), 1200);
		return () => clearTimeout(timer);
	}, [value]);
	return changed;
}

interface VolumeHudProps extends HudProps {
	/** Shown as 0; `percent` keeps the level it goes back to. */
	muted: boolean;
	onToggleMute: () => void;
	/** Whether the programs' own volumes are in view. */
	mixerOpen: boolean;
	onMixerOpen: (open: boolean) => void;
	apps: MixerApp[];
	/** Said in the mixer when there are no programs. */
	note: string;
	onAppPercent: (id: number, percent: number, grabbed?: number) => void;
	onAppMute: (id: number) => void;
	/** The visible card, mixer included. */
	shellRef?: Ref<HTMLDivElement>;
}

export function VolumeHud({
	percent,
	muted,
	onPercent,
	onToggleMute,
	mixerOpen,
	onMixerOpen,
	apps,
	note,
	onAppPercent,
	onAppMute,
	shellRef,
	layout = "side-reflective",
	meter,
	...card
}: VolumeHudProps) {
	useTranslation();
	const level = muted ? 0 : Math.round(percent);
	const changed = useJustChanged(level);
	const columns = Math.min(Math.max(apps.length, apps.length ? 1 : 3), MAX_COLUMNS);
	const look = hudLook(layout, mixerOpen);
	return (
		<HudCard {...card} look={look}>
			<div
				ref={shellRef}
				className="hud-shell"
				style={shellSize(look, mixerOpen ? panelWidth(columns) : 0)}
			>
				<Level
					shape={LEVEL_SHAPE[look]}
					meter={meter}
					percent={percent}
					muted={muted}
					label={t("notch.music.volume")}
					icon={<VolumeGlyph percent={level} />}
					onPercent={onPercent}
					onToggleMute={onToggleMute}
				>
					<button
						type="button"
						className={`hud-mixer-button${changed ? " shows-number" : ""}`}
						aria-label={t("overlay.volume.mixer")}
						aria-expanded={mixerOpen}
						title={t("overlay.volume.mixer")}
						onClick={() => onMixerOpen(!mixerOpen)}
					>
						<span className="hud-number">{level}%</span>
						<MixerIcon size={15} />
					</button>
				</Level>
				<Presence show={mixerOpen} ms={110}>
					{(leave) => (
						<div
							{...leave}
							className="hud-mixer"
							style={{
								width: panelWidth(columns),
								gridTemplateColumns: `repeat(${columns}, ${COLUMN}px)`
							}}
							// With more programs than fit, the wheel scrolls the list instead.
							onWheelCapture={(e) => {
								const list = e.currentTarget;
								if (list.scrollHeight > list.clientHeight) e.stopPropagation();
							}}
						>
							{apps.map((app) => (
								<Level
									key={app.id}
									meter={meter}
									percent={app.percent}
									muted={app.muted}
									label={app.name}
									icon={
										<span className={`hud-app${app.muted ? " is-muted" : ""}`}>{app.icon}</span>
									}
									onPercent={(next, grabbed) => onAppPercent(app.id, next, grabbed)}
									onToggleMute={() => onAppMute(app.id)}
								>
									<span className="hud-number">{app.muted ? 0 : Math.round(app.percent)}%</span>
								</Level>
							))}
							{apps.length === 0 && <p className="hud-note">{note}</p>}
						</div>
					)}
				</Presence>
			</div>
		</HudCard>
	);
}
