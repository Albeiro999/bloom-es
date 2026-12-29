import { memo, useEffect, useRef } from "react";
import { motionReduced } from "../motion";
import { listen } from "../tauriEvent";
import { onPixelRatioChange } from "../windowRegion";
import "./MusicVisualizer.css";

export const VISUALIZERS = [
	"equalizer-pro",
	"liquid-wave",
	"halo-spectrum",
	"spinning-vinyl",
	"ambient-pulse",
	"dot-matrix-vu"
] as const;
export type VisualizerVariant = (typeof VISUALIZERS)[number];

/** Setting. Anything else means the five bars Bloom always had. */
export const VISUALIZER_KEY = "bloom-visualizer-style";

export function parseVisualizer(raw: unknown): VisualizerVariant | null {
	return VISUALIZERS.find((variant) => variant === raw) ?? null;
}

/** The quietest a band arrives. */
const FLOOR = 0.18;

const level = (band: number) =>
	Number.isFinite(band) ? Math.min(1, Math.max(0, (band - FLOOR) / (1 - FLOOR))) : 0;

/** The bands, interpolated over as many columns as `out` has, from 0 to 1. */
export function spread(bands: ArrayLike<number>, out: Float32Array): Float32Array {
	const last = bands.length - 1;
	if (last < 0) return out.fill(0);
	for (let i = 0; i < out.length; i++) {
		const at = out.length > 1 ? (i / (out.length - 1)) * last : last / 2;
		const low = Math.floor(at);
		const from = level(bands[low]);
		out[i] = from + (level(bands[Math.min(last, low + 1)]) - from) * (at - low);
	}
	return out;
}

/** How long a peak stays up, and how it falls, in heights per ms². */
const HOLD_MS = 450;
const GRAVITY = 0.000004;

/** Peak hold: it goes up with the level, waits, and then falls ever faster. */
export function stepPeak(
	peak: number,
	level: number,
	heldMs: number,
	dtMs: number
): { peak: number; heldMs: number } {
	if (level >= peak) return { peak: level, heldMs: 0 };
	const held = heldMs + dtMs;
	// The distance after `t` ms of falling is g·t²/2, whatever the steps it is cut into.
	const fallen = Math.max(0, held - HOLD_MS);
	const before = Math.max(0, heldMs - HOLD_MS);
	const next = peak - (GRAVITY / 2) * (fallen ** 2 - before ** 2);
	return next <= level ? { peak: level, heldMs: 0 } : { peak: next, heldMs: held };
}

/** Smoothing that takes the same time at any frame rate. */
export function ease(
	from: number,
	to: number,
	dtMs: number,
	riseMs: number,
	fallMs: number
): number {
	const tau = to > from ? riseMs : fallMs;
	return to + (from - to) * Math.exp(-dtMs / tau);
}

export function canDraw({
	isPlaying,
	paused,
	saver,
	still,
	hidden
}: {
	isPlaying: boolean;
	paused: boolean;
	saver: boolean;
	still: boolean;
	hidden: boolean;
}): boolean {
	return isPlaying && !paused && !saver && !still && !hidden;
}

/** A millisecond less than its share, or a 60 Hz screen would skip one of each three. */
const FRAME_MS = 1000 / 30 - 1;

const moves = (isPlaying: boolean, paused: boolean) =>
	canDraw({
		isPlaying,
		paused,
		saver: document.documentElement.dataset.batterySaver === "true",
		still: motionReduced(),
		hidden: document.hidden
	});

/** Calls back when something outside the props may have started or stopped the movement. */
function watchPage(changed: () => void) {
	const observer = new MutationObserver(changed);
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["style", "class", "data-battery-saver", "data-motion"]
	});
	const reduced = matchMedia("(prefers-reduced-motion: reduce)");
	reduced.addEventListener("change", changed);
	document.addEventListener("visibilitychange", changed);
	return () => {
		observer.disconnect();
		reduced.removeEventListener("change", changed);
		document.removeEventListener("visibilitychange", changed);
	};
}

/** The only audio listener of a component, held only while it moves. */
function audioFeed(heard: (bands: number[]) => void) {
	let unlisten: Promise<() => void> | null = null;
	return (on: boolean) => {
		if (on)
			unlisten ??= listen<{ frequencies: number[] }>("audio-visualization", ({ payload }) =>
				heard(payload.frequencies)
			);
		else {
			unlisten?.then((stop) => stop());
			unlisten = null;
		}
	};
}

/** Silence sends nothing: after this long without bands, it is silent. */
const SILENT_MS = 250;

type CanvasVariant = "equalizer-pro" | "liquid-wave" | "halo-spectrum" | "dot-matrix-vu";

const RAYS = 28;
const DOT_ROWS = 6;
const EQ_BARS = 9;

const columnsOf = (variant: CanvasVariant, width: number) =>
	variant === "equalizer-pro"
		? EQ_BARS
		: variant === "liquid-wave"
			? 7
			: variant === "halo-spectrum"
				? RAYS / 2 + 1
				: // About one dot per square cell, with room for its gap.
					Math.max(5, Math.min(24, Math.round(width / 4)));

function Canvas({
	variant,
	isPlaying,
	paused,
	width,
	height
}: {
	variant: CanvasVariant;
	isPlaying: boolean;
	paused: boolean;
	width: number;
	height: number;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const playing = useRef({ isPlaying, paused });
	playing.current = { isPlaying, paused };
	const update = useRef<() => void>(() => {});

	useEffect(() => {
		const canvas = ref.current!;
		const context = canvas.getContext("2d");
		if (!context) return;

		const count = columnsOf(variant, width);
		const target = new Float32Array(count);
		const shown = new Float32Array(count);
		const peaks = new Float32Array(count);
		const held = new Float32Array(count);
		// What it shows while nothing moves: a low, soft arch.
		const resting = new Float32Array(count);
		for (let i = 0; i < count; i++)
			resting[i] =
				variant === "liquid-wave" ? 0.08 : 0.1 + 0.2 * Math.sin((Math.PI * (i + 0.5)) / count);
		const xs = new Float32Array(count);
		const ys = new Float32Array(count);

		let ink = "#fff";
		let accent = "#0a84ff";
		let warn = "#ffd60a";
		let fade: CanvasGradient | null = null;
		let live = false;
		let frame = 0;
		let drawnAt = 0;
		let heardAt = 0;
		let phase = 0;

		const colors = () => {
			const style = getComputedStyle(document.documentElement);
			const read = (name: string, fallback: string) =>
				style.getPropertyValue(name).trim() || fallback;
			ink = read("--ink-primary", "#fff");
			accent = read("--accent", "#0a84ff");
			warn = read("--state-warn", "#ffd60a");
			fade = null;
		};

		const bar = (x: number, y: number, w: number, h: number) => {
			context.beginPath();
			context.roundRect(x, y, w, h, Math.min(w, h) / 2);
			context.fill();
		};

		const bars = () => {
			const gap = width / (count * 2.6);
			const w = (width - gap * (count - 1)) / count;
			if (!fade) {
				fade = context.createLinearGradient(0, height, 0, 0);
				fade.addColorStop(0, accent);
				fade.addColorStop(1, ink);
			}
			for (let i = 0; i < count; i++) {
				const x = i * (w + gap);
				const h = Math.max(w, shown[i] * (height - 3));
				context.fillStyle = fade;
				bar(x, height - h, w, h);
				const top = Math.max(w, peaks[i] * (height - 3));
				if (top > h + 1) {
					context.fillStyle = ink;
					context.fillRect(x, height - top - 1.5, w, 1.5);
				}
			}
		};

		const wave = (color: string, alpha: number, shift: number, scale: number) => {
			const step = width / (count - 1);
			for (let i = 0; i < count; i++) {
				const swell = shown[(i + shift) % count];
				const ripple = Math.sin(phase * (1 + shift * 0.2) + i * 1.4 + shift * 2);
				xs[i] = i * step;
				ys[i] = height - height * (0.22 + swell * scale * (0.5 + 0.22 * ripple));
			}
			context.beginPath();
			context.moveTo(0, ys[0]);
			// Catmull-Rom through the points, written as beziers.
			for (let i = 0; i < count - 1; i++) {
				const a = Math.max(0, i - 1);
				const d = Math.min(count - 1, i + 2);
				context.bezierCurveTo(
					xs[i] + (xs[i + 1] - xs[a]) / 6,
					ys[i] + (ys[i + 1] - ys[a]) / 6,
					xs[i + 1] - (xs[d] - xs[i]) / 6,
					ys[i + 1] - (ys[d] - ys[i]) / 6,
					xs[i + 1],
					ys[i + 1]
				);
			}
			context.lineTo(width, height);
			context.lineTo(0, height);
			context.closePath();
			context.fillStyle = color;
			context.globalAlpha = alpha;
			context.fill();
			context.globalAlpha = 1;
		};

		const halo = () => {
			const [x, y] = [width / 2, height / 2];
			const outer = Math.min(width, height) / 2;
			const inner = outer * 0.52;
			const line = Math.max(1, outer / 12);
			context.lineCap = "round";
			context.lineWidth = line;
			context.strokeStyle = ink;
			context.globalAlpha = 0.35;
			context.beginPath();
			context.arc(x, y, inner - line, 0, Math.PI * 2);
			context.stroke();
			context.globalAlpha = 1;
			context.strokeStyle = accent;
			context.beginPath();
			for (let i = 0; i < RAYS; i++) {
				const at = shown[i <= RAYS / 2 ? i : RAYS - i];
				const angle = (i / RAYS) * Math.PI * 2 - Math.PI / 2;
				const far = inner + 0.5 + at * (outer - inner - line);
				context.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
				context.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far);
			}
			context.stroke();
		};

		const dots = () => {
			const [w, h] = [width / count, height / DOT_ROWS];
			const radius = Math.min(w, h) * 0.38;
			for (let i = 0; i < count; i++) {
				const lit = Math.max(1, Math.round(shown[i] * DOT_ROWS));
				const top = Math.round(peaks[i] * DOT_ROWS) - 1;
				for (let row = 0; row < DOT_ROWS; row++) {
					const on = row < lit || row === top;
					context.globalAlpha = on ? 1 : 0.16;
					context.fillStyle = on && row === DOT_ROWS - 1 ? warn : ink;
					context.beginPath();
					context.arc((i + 0.5) * w, height - (row + 0.5) * h, radius, 0, Math.PI * 2);
					context.fill();
				}
			}
			context.globalAlpha = 1;
		};

		const paint = () => {
			context.clearRect(0, 0, width, height);
			if (variant === "equalizer-pro") bars();
			else if (variant === "halo-spectrum") halo();
			else if (variant === "dot-matrix-vu") dots();
			else {
				wave(accent, 0.35, 2, 1.1);
				wave(ink, 0.9, 0, 0.85);
			}
		};

		const rest = () => {
			shown.set(resting);
			peaks.set(resting);
			held.fill(0);
			target.fill(0);
			phase = 0;
			paint();
		};

		const step = (now: number) => {
			frame = 0;
			if (now - drawnAt < FRAME_MS) {
				frame = requestAnimationFrame(step);
				return;
			}
			// After a rest there is no last frame to measure from.
			const dt = Math.min(now - drawnAt, 100);
			drawnAt = now;
			if (now - heardAt > SILENT_MS) target.fill(0);
			let moving = false;
			let energy = 0;
			for (let i = 0; i < count; i++) {
				shown[i] = ease(shown[i], target[i], dt, 45, 160);
				const peak = stepPeak(peaks[i], shown[i], held[i], dt);
				peaks[i] = peak.peak;
				held[i] = peak.heldMs;
				energy += shown[i];
				if (Math.abs(target[i] - shown[i]) > 0.004 || peaks[i] - shown[i] > 0.004) moving = true;
			}
			phase += (dt / 1000) * (1.5 + (energy / count) * 6);
			paint();
			if (moving || now - heardAt <= SILENT_MS) frame = requestAnimationFrame(step);
		};

		const feed = audioFeed((bands) => {
			spread(bands, target);
			heardAt = performance.now();
			frame ||= requestAnimationFrame(step);
		});

		const sync = () => {
			const next = moves(playing.current.isPlaying, playing.current.paused);
			feed(next);
			if (next === live) return;
			live = next;
			if (live) return;
			cancelAnimationFrame(frame);
			frame = 0;
			rest();
		};
		update.current = sync;

		const back = () => {
			const ratio = window.devicePixelRatio;
			canvas.width = Math.round(width * ratio);
			canvas.height = Math.round(height * ratio);
			context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
			fade = null;
			if (live) paint();
			else rest();
		};

		colors();
		back();
		sync();
		const unwatchRatio = onPixelRatioChange(back);
		const unwatchPage = watchPage(() => {
			const before = ink + accent + warn;
			colors();
			sync();
			if (before !== ink + accent + warn) paint();
		});

		return () => {
			update.current = () => {};
			feed(false);
			cancelAnimationFrame(frame);
			unwatchRatio();
			unwatchPage();
		};
	}, [variant, width, height]);

	useEffect(() => update.current(), [isPlaying, paused]);

	return <canvas ref={ref} />;
}

const TURN_MS = 1800;
const SPIN_RAMP_MS = 900;

function Vinyl({
	isPlaying,
	paused,
	height,
	artwork
}: {
	isPlaying: boolean;
	paused: boolean;
	height: number;
	artwork?: string | null;
}) {
	const disc = useRef<HTMLDivElement>(null);
	const arm = useRef<HTMLDivElement>(null);
	const playing = useRef({ isPlaying, paused });
	playing.current = { isPlaying, paused };
	const update = useRef<() => void>(() => {});

	useEffect(() => {
		const spin = disc.current!.animate([{ rotate: "0deg" }, { rotate: "360deg" }], {
			duration: TURN_MS,
			iterations: Infinity
		});
		spin.pause();
		let speed = 0;
		let goal = 0;
		let frame = 0;
		let last = 0;

		const ramp = (now: number) => {
			const change = Math.max(0, now - last) / SPIN_RAMP_MS;
			last = now;
			speed = goal > speed ? Math.min(goal, speed + change) : Math.max(goal, speed - change);
			spin.updatePlaybackRate(speed);
			if (speed === 0) spin.pause();
			frame = speed === goal ? 0 : requestAnimationFrame(ramp);
		};

		const sync = () => {
			const { isPlaying, paused } = playing.current;
			const live = moves(isPlaying, paused);
			arm.current!.classList.toggle("mv-arm--on", isPlaying);
			goal = live ? 1 : 0;
			// Off screen, in a game or saving: nothing runs, so it stops where it is.
			if (!moves(true, paused)) {
				cancelAnimationFrame(frame);
				frame = 0;
				speed = 0;
				spin.pause();
				return;
			}
			if (speed === goal || frame) return;
			if (goal) {
				spin.updatePlaybackRate(speed);
				spin.play();
			}
			last = performance.now();
			frame = requestAnimationFrame(ramp);
		};
		update.current = sync;
		sync();
		const unwatch = watchPage(sync);

		return () => {
			update.current = () => {};
			cancelAnimationFrame(frame);
			spin.cancel();
			unwatch();
		};
	}, []);

	useEffect(() => update.current(), [isPlaying, paused]);

	return (
		<div className="mv-deck" style={{ width: height, height }}>
			<div ref={disc} className="mv-disc">
				<span className="mv-label">{artwork && <img src={artwork} alt="" />}</span>
			</div>
			<span className="mv-shine" />
			<div ref={arm} className="mv-arm" />
		</div>
	);
}

/** Size and opacity of each circle, at rest and what the bass adds. */
const PULSES = [
	{ scale: 0.72, grow: 0.5, alpha: 0.25, more: 0.35 },
	{ scale: 0.5, grow: 0.4, alpha: 0.45, more: 0.4 },
	{ scale: 0.28, grow: 0.3, alpha: 0.8, more: 0.2 }
];

function Pulse({ isPlaying, paused, size }: { isPlaying: boolean; paused: boolean; size: number }) {
	const ref = useRef<HTMLDivElement>(null);
	const playing = useRef({ isPlaying, paused });
	playing.current = { isPlaying, paused };
	const update = useRef<() => void>(() => {});

	useEffect(() => {
		const rings = ref.current!.children as HTMLCollectionOf<HTMLElement>;
		let [target, shown, live] = [0, 0, false];
		let [frame, drawnAt, heardAt] = [0, 0, 0];

		const paint = () => {
			for (let i = 0; i < rings.length; i++) {
				const { scale, grow, alpha, more } = PULSES[i];
				rings[i].style.transform = `scale(${(scale + grow * shown).toFixed(3)})`;
				rings[i].style.opacity = (alpha + more * shown).toFixed(3);
			}
		};

		const step = (now: number) => {
			frame = 0;
			if (now - drawnAt < FRAME_MS) {
				frame = requestAnimationFrame(step);
				return;
			}
			const dt = Math.min(now - drawnAt, 100);
			drawnAt = now;
			if (now - heardAt > SILENT_MS) target = 0;
			shown = ease(shown, target, dt, 60, 240);
			paint();
			if (Math.abs(target - shown) > 0.004 || now - heardAt <= SILENT_MS)
				frame = requestAnimationFrame(step);
		};

		const feed = audioFeed((bands) => {
			// The first two bands: the beat lives in the bass.
			target = (level(bands[0]) + level(bands[1])) / 2;
			heardAt = performance.now();
			frame ||= requestAnimationFrame(step);
		});

		const sync = () => {
			const next = moves(playing.current.isPlaying, playing.current.paused);
			feed(next);
			if (next === live) return;
			live = next;
			if (live) return;
			cancelAnimationFrame(frame);
			frame = 0;
			target = shown = 0;
			paint();
		};
		update.current = sync;
		paint();
		sync();
		const unwatch = watchPage(sync);

		return () => {
			update.current = () => {};
			feed(false);
			cancelAnimationFrame(frame);
			unwatch();
		};
	}, []);

	useEffect(() => update.current(), [isPlaying, paused]);

	return (
		<div ref={ref} className="mv-pulse" style={{ width: size, height: size }}>
			{PULSES.map(({ scale }) => (
				<span key={scale} />
			))}
		</div>
	);
}

export const MusicVisualizer = memo(function MusicVisualizer({
	variant,
	isPlaying,
	paused = false,
	width = 34,
	height = 20,
	artwork
}: {
	variant: VisualizerVariant;
	isPlaying: boolean;
	/** Not on screen, or a game is in front: nothing runs. */
	paused?: boolean;
	/** CSS px. */
	width?: number;
	height?: number;
	/** Cover for the label of the vinyl. */
	artwork?: string | null;
}) {
	const state = { isPlaying, paused };
	return (
		<div className={`mv mv--${variant}`} style={{ width, height }} aria-hidden="true">
			{variant === "spinning-vinyl" ? (
				<Vinyl {...state} height={Math.min(width, height)} artwork={artwork} />
			) : variant === "ambient-pulse" ? (
				<Pulse {...state} size={Math.min(width, height)} />
			) : (
				<Canvas key={variant} {...state} variant={variant} width={width} height={height} />
			)}
		</div>
	);
});
