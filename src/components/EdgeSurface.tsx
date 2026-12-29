import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { motionReduced } from "../motion";
import {
	edgeSurfaceContour,
	hiddenContour,
	resolveCornerRadius,
	type CornerRadius,
	type Flares
} from "./edgeSurfaceContour";
import "./EdgeSurface.css";
// The overlay draws without components/Motion, which is who brings it to the other windows.
import "./Motion.css";

type Edge = "top" | "bottom" | "left" | "right";

interface Point {
	x: number;
	y: number;
}

/** What moves over the rim without changing its shape. */
interface RimLight {
	/** Where a light over the rim is, in CSS px from the corner of the surface (which
	 * starts 13 px before the pill). Null: only the still reflection. */
	rimPoint?: Point | null;
	/** From 0 to 1, how much of the rim is lit with the accent. Null: none. */
	progress?: number | null;
}

interface EdgeSurfaceProps extends RimLight {
	/** The screen edge the surface hangs from. */
	edge: Edge;
	/** Show the concave flares that bridge the pill to the edge. Only one of them, in a
	 * corner of the screen: the other side is against it. */
	flares?: Flares;
	/** Draw one continuous reflective contour around the surface. */
	reflective?: boolean;
	/** UI zoom/scale, in addition to the monitor's device pixel ratio. */
	resolutionScale?: number;
	/** It floats: the rim goes around the side of the screen edge too, and there are no flares. */
	closedBottom?: boolean;
	/** The light of the rim goes with the pointer while it is near. Instead of `rimPoint`. */
	followPointer?: boolean;
}

/** At most 30 a second: a color that fades is not told apart from more. A millisecond
 * less than its share, or a 60 Hz screen would skip one of each three. */
const TONE_MS = 1000 / 30 - 1;
/** How long the rim rests before its canvas is cut down to what it uses. */
const REST_MS = 2000;
/** The canvas grows by blocks: reallocating at every fractional resize clears it each time. */
const BLOCK = 64;
/** How far the light of `rimPoint` reaches along the rim. */
const LIGHT_REACH = 180;
/** How much the light of the pointer comes in or goes out in each of those 30. */
const GLOW_STEP = 0.25;

/** Draws what changed, and says whether it wants the next frame too. */
type Painter = (now: number) => boolean;
const awake = new Set<Painter>();
let frame = 0;

/** The only animation frame of all the rims of a window. It stops when none has anything to do. */
function onFrame(now: number) {
	// First: if one of them fails, the next change starts it again.
	frame = 0;
	for (const painter of awake) if (!painter(now)) awake.delete(painter);
	if (awake.size) frame ||= requestAnimationFrame(onFrame);
}

function wake(painter: Painter) {
	awake.add(painter);
	frame ||= requestAnimationFrame(onFrame);
}

/** The contour with the side of the screen at y = 0. `radii`: the corners of the pill, by rows. */
export function rimContour(
	width: number,
	height: number,
	radii: readonly CornerRadius[],
	edge: "top" | "bottom",
	flares: Flares,
	closed: boolean
): string {
	if (!closed) return edgeSurfaceContour(width, height, radii, edge, flares);
	const [topLeft, topRight, bottomLeft, bottomRight] = radii;
	const rows =
		edge === "bottom"
			? [topLeft, topRight, bottomLeft, bottomRight]
			: [bottomLeft, bottomRight, topLeft, topRight];
	const path = edgeSurfaceContour(width, height, rows, "bottom", false);
	return path.endsWith("Z") ? path : `${path} Z`;
}

/** Where the pointer is over a surface `width` by `height` that is drawn in `box` (they differ
 * when it is scaled), or null if its light would not get to the rim. */
export function nearRim(
	pointer: Point,
	box: { left: number; top: number; width: number; height: number },
	width: number,
	height: number
): Point | null {
	if (!(box.width > 0 && box.height > 0)) return null;
	const x = ((pointer.x - box.left) * width) / box.width;
	const y = ((pointer.y - box.top) * height) / box.height;
	const outside = Math.hypot(Math.max(-x, 0, x - width), Math.max(-y, 0, y - height));
	const inside = Math.min(x, width - x, y, height - y);
	return outside < LIGHT_REACH && inside < LIGHT_REACH ? { x, y } : null;
}

interface RimShape {
	edge: Edge;
	flares: Flares;
	closed: boolean;
	resolutionScale: number;
}

/** Keeps the reflective contour of a surface drawn on its canvas. */
export function attachRim(
	surface: HTMLElement,
	canvas: HTMLCanvasElement,
	{ edge, flares, closed, resolutionScale }: RimShape,
	light: RefObject<RimLight & { pointer?: Point | null }>
) {
	const parent = surface.parentElement!;
	const context = canvas.getContext("2d");
	if (!context) return null;
	/** At a side of the screen it is drawn as at the top or the bottom, with x and y swapped. */
	const upright = edge === "left" || edge === "right";
	const side = edge === "top" || edge === "left" ? "top" : "bottom";
	/** Along the screen edge, and out of it. */
	let [width, height] = [0, 0];
	/** What changed since it was drawn: the shape, its colors, or its lights. */
	let [shape, tone, glide] = [true, true, false];
	let tonedAt = -Infinity;
	/** The color of the notch is on its way to another one. */
	let fading = false;
	let resized = false;

	let colors: string[] = [];
	let lit: RimLight = {};
	/** How bright the light is: the one of the pointer comes in and goes out in a few steps. */
	let glow = 1;
	let drawn = "";
	let contour = "";
	let outline = "";
	let ratio = 1;
	let path = new Path2D();
	let length = 0;
	let backedRatio = 0;
	/** The corner of the canvas that has something on it, in its own pixels. */
	let painted = [canvas.width, canvas.height];
	let rest: ReturnType<typeof setTimeout> | undefined;

	const back = (w: number, h: number) => {
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
			painted = [0, 0];
		}
		backedRatio = ratio;
		canvas.style.width = `${w / ratio}px`;
		canvas.style.height = `${h / ratio}px`;
	};

	const strokePath = (reached: number | null) => {
		const [line, flank, highlight, specular, accent] = colors;
		const { rimPoint } = lit;
		context.save();
		if (side === "bottom") {
			context.translate(0, height);
			context.scale(1, -1);
		}
		const reflection = context.createLinearGradient(0, 0, 0, height);
		reflection.addColorStop(0, line);
		reflection.addColorStop(0.45, flank);
		reflection.addColorStop(1, highlight);
		context.clip(path);
		context.strokeStyle = reflection;
		context.lineWidth = 4;
		context.globalAlpha = 0.16;
		context.stroke(path);
		context.lineWidth = 2;
		context.globalAlpha = 1;
		context.stroke(path);
		if (rimPoint) {
			const x = upright ? rimPoint.y : rimPoint.x;
			const out = upright ? rimPoint.x : rimPoint.y;
			const y = side === "bottom" ? height - out : out;
			const spot = context.createRadialGradient(x, y, 0, x, y, LIGHT_REACH);
			spot.addColorStop(0, specular);
			spot.addColorStop(1, `rgb(from ${specular} r g b / 0)`);
			context.strokeStyle = spot;
			context.lineWidth = 3;
			context.globalAlpha = glow;
			context.stroke(path);
		}
		if (reached !== null) {
			context.setLineDash([reached, length + hiddenContour(height, flares)]);
			context.strokeStyle = accent;
			// Its glow first. The path clips both, so only what falls inside is seen.
			context.lineWidth = 12;
			context.globalAlpha = 0.24;
			context.stroke(path);
			context.lineWidth = 4;
			context.globalAlpha = 1;
			context.stroke(path);
		}
		context.restore();
	};

	/** The length of the rim that is lit, to the pixel: less than that is not worth drawing. */
	const reach = () => {
		if (lit.progress == null) return null;
		if (!length) {
			const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
			probe.setAttribute("d", contour);
			length = probe.getTotalLength() - hiddenContour(height, flares);
		}
		return Math.round(length * ratio * Math.min(1, Math.max(0, lit.progress))) / ratio;
	};

	const relight = () => {
		const { rimPoint, progress, pointer } = light.current;
		glide = false;
		if (pointer === undefined) {
			lit = { rimPoint, progress };
			glow = 1;
			return;
		}
		const still = document.documentElement.dataset.batterySaver === "true" || motionReduced();
		const [w, h] = upright ? [height, width] : [width, height];
		const at = pointer && !still ? nearRim(pointer, surface.getBoundingClientRect(), w, h) : null;
		if (!lit.rimPoint) glow = 0;
		glow = still ? 0 : Math.min(1, Math.max(0, glow + (at ? GLOW_STEP : -GLOW_STEP)));
		// It goes out where it was.
		lit = { rimPoint: glow > 0 ? (at ?? lit.rimPoint) : null, progress };
		glide = glow > 0 && (at === null || glow < 1);
	};

	/** The rim fades out along the flares. */
	const fadeFlares = () => {
		const fade = context.createLinearGradient(0, 0, width, 0);
		fade.addColorStop(0, flares === "end" ? "white" : "transparent");
		fade.addColorStop(13 / width, "white");
		fade.addColorStop(1 - 13 / width, "white");
		fade.addColorStop(1, flares === "start" ? "white" : "transparent");
		context.save();
		// Without it, this way of mixing goes over the whole canvas.
		context.beginPath();
		context.rect(0, 0, width, height);
		context.clip();
		context.globalCompositeOperation = "destination-in";
		context.fillStyle = fade;
		context.fillRect(0, 0, width, height);
		context.restore();
	};

	const isToneDue = (now: number) => (tone || fading || glide) && now - tonedAt >= TONE_MS;

	/** The corners of the pill, by rows and as they are drawn. */
	const cornerRadii = (): CornerRadius[] => {
		const style = getComputedStyle(parent);
		// Percentages reference the pill; the surface extends 13px past each side.
		const [w, h] = upright ? [height, width - 26] : [width - 26, height];
		const [topLeft, topRight, bottomLeft, bottomRight] = [
			style.borderTopLeftRadius,
			style.borderTopRightRadius,
			style.borderBottomLeftRadius,
			style.borderBottomRightRadius
		].map((value) => resolveCornerRadius(value, w, h));
		if (!upright) return [topLeft, topRight, bottomLeft, bottomRight];
		return [topLeft, bottomLeft, topRight, bottomRight].map(([x, y]) => [y, x] as const);
	};

	const draw = (now: number) => {
		if (!(width > 26 && height > 0)) {
			shape = false;
			return;
		}
		if (isToneDue(now)) {
			if (tone || fading) readColors();
			relight();
			tone = false;
			tonedAt = now;
		}
		if (shape) {
			shape = false;
			ratio = window.devicePixelRatio * Math.max(1, resolutionScale);
			outline = rimContour(width, height, cornerRadii(), side, flares, closed);
		}
		if (outline !== contour) {
			contour = outline;
			path = new Path2D(contour);
			length = 0;
		}
		const reached = reach();
		const { rimPoint } = lit;
		const next = [outline, ratio, ...colors, rimPoint?.x, rimPoint?.y, glow, reached].join("|");
		if (next === drawn) return;
		drawn = next;
		const [across, down] = upright ? [height, width] : [width, height];
		const w = Math.ceil((across * ratio) / BLOCK) * BLOCK;
		const h = Math.ceil((down * ratio) / BLOCK) * BLOCK;
		if (w > canvas.width || h > canvas.height || ratio !== backedRatio)
			back(Math.max(w, canvas.width), Math.max(h, canvas.height));
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, painted[0], painted[1]);
		painted = [Math.ceil(across * ratio), Math.ceil(down * ratio)];
		if (upright) context.setTransform(0, ratio, ratio, 0, 0, 0);
		else context.setTransform(ratio, 0, 0, ratio, 0, 0);
		strokePath(reached);
		if (flares && !closed) fadeFlares();

		clearTimeout(rest);
		if (w * h < (canvas.width * canvas.height) / 2)
			rest = setTimeout(() => {
				back(w, h);
				drawn = "";
				draw(performance.now());
			}, REST_MS);
	};

	const readColors = () => {
		const style = getComputedStyle(surface);
		colors = [
			"--surface-line",
			"--surface-side-light",
			"--surface-highlight",
			"--rim-specular",
			"--accent"
		].map((name) => style.getPropertyValue(name).trim() || "transparent");
	};

	const painter: Painter = (now) => {
		// While the size changes it is drawn by the observer, once laid out.
		if (resized) {
			resized = false;
			return true;
		}
		if (!shape && !isToneDue(now)) return tone || fading || glide;
		draw(now);
		// One more: Motion writes its next value before this frame, and it is drawn in it.
		return true;
	};
	const change = (what: { shape?: boolean; tone?: boolean; glide?: boolean }) => {
		shape ||= what.shape ?? false;
		tone ||= what.tone ?? false;
		glide ||= what.glide ?? false;
		wake(painter);
	};

	// A new size is drawn after layout and before paint, in the same frame. Moving or
	// fading the surface measures and draws nothing.
	const resize = new ResizeObserver(([{ contentRect }]) => {
		[width, height] = upright
			? [contentRect.height, contentRect.width]
			: [contentRect.width, contentRect.height];
		resized = shape = true;
		draw(performance.now());
		wake(painter);
	});
	resize.observe(surface);

	const cornersOf = ({ style }: HTMLElement) =>
		[
			style.borderTopLeftRadius,
			style.borderTopRightRadius,
			style.borderBottomLeftRadius,
			style.borderBottomRightRadius
		].join(",");
	let corners = cornersOf(parent);
	let { className } = parent;
	const mutations = new MutationObserver(() => {
		const before = [corners, className];
		corners = cornersOf(parent);
		className = parent.className;
		if (className !== before[1]) change({ shape: true, tone: true });
		else if (corners !== before[0]) change({ shape: true });
	});
	mutations.observe(parent, { attributes: true, attributeFilter: ["style", "class"] });
	const theme = new MutationObserver(() => change({ shape: true, tone: true }));
	theme.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["style", "class", "data-style", "data-material", "data-geometry"]
	});

	// The notch interpolates its registered background colour on hover. The rim follows
	// it during that short CSS transition too, even when its size already stopped changing.
	const onTransition = (event: TransitionEvent) => {
		if (event.target !== parent || event.propertyName !== "--notch-bg") return;
		fading = event.type === "transitionrun";
		// The last color, whenever the one before was.
		if (!fading) tonedAt = -Infinity;
		change({ tone: true });
	};
	const TRANSITIONS = ["transitionrun", "transitionend", "transitioncancel"] as const;
	for (const name of TRANSITIONS) parent.addEventListener(name, onTransition);
	const onWindowResize = () => change({ shape: true });
	window.addEventListener("resize", onWindowResize);

	return {
		/** `light` has something new. */
		relight: () => change({ glide: true }),
		stop() {
			resize.disconnect();
			mutations.disconnect();
			theme.disconnect();
			awake.delete(painter);
			clearTimeout(rest);
			for (const name of TRANSITIONS) parent.removeEventListener(name, onTransition);
			window.removeEventListener("resize", onWindowResize);
		}
	};
}

const WASH = 32;
/** The spots of the wash: x, y and size in its pixels, how far their hue is from the accent, and alpha. */
const SPOTS = [
	[8, 10, 15, 0, 0.6],
	[25, 7, 13, 38, 0.42],
	[20, 25, 16, -32, 0.5]
] as const;

/** The colors of the moving background. It has 32 by 32 pixels: stretching them is what makes
 * them soft, and the graphics card does that for free. */
function paintWash(canvas: HTMLCanvasElement, accent: string) {
	const context = canvas.getContext("2d");
	if (!context) return;
	context.clearRect(0, 0, WASH, WASH);
	for (const [x, y, size, turn, alpha] of SPOTS) {
		const color = `oklch(from ${accent} l c calc(h + ${turn}) / `;
		const spot = context.createRadialGradient(x, y, 0, x, y, size);
		spot.addColorStop(0, `${color}${alpha})`);
		spot.addColorStop(1, `${color}0)`);
		context.fillStyle = spot;
		context.fillRect(0, 0, WASH, WASH);
	}
}

const GRAIN = 128;
let grain = "";
/** A still tile of noise, one per window. Without it, a gradient this wide shows its steps. */
function grainTile(): string {
	if (grain) return grain;
	const tile = document.createElement("canvas");
	tile.width = tile.height = GRAIN;
	const context = tile.getContext("2d");
	if (!context) return "none";
	const image = context.createImageData(GRAIN, GRAIN);
	for (let i = 0; i < image.data.length; i += 4) {
		image.data.fill(Math.random() < 0.5 ? 0 : 255, i, i + 3);
		image.data[i + 3] = Math.random() * 20;
	}
	context.putImageData(image, 0, 0);
	return (grain = `url(${tile.toDataURL()})`);
}

/** The moving background of `bloom-theme-animated`. Nothing is painted until it is on. */
function LiveBackground() {
	const wash = useRef<HTMLCanvasElement>(null);
	const noise = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		const root = document.documentElement;
		let shown = "";
		const paint = () => {
			if (!root.hasAttribute("data-bloom-anim")) return;
			const accent = getComputedStyle(root).getPropertyValue("--accent").trim() || "#007aff";
			if (accent === shown) return;
			shown = accent;
			paintWash(wash.current!, accent);
			noise.current!.style.backgroundImage = grainTile();
		};
		paint();
		const theme = new MutationObserver(paint);
		theme.observe(root, {
			attributes: true,
			attributeFilter: ["style", "class", "data-bloom-anim"]
		});
		return () => theme.disconnect();
	}, []);
	return (
		<span className="edge-surface-anim">
			<canvas ref={wash} width={WASH} height={WASH} className="edge-surface-wash" />
			<span ref={noise} className="edge-surface-grain" />
		</span>
	);
}

/** The fill and flares remain CSS; only the reflective contour is rasterized. */
export function EdgeSurface({
	edge,
	flares = true,
	reflective = false,
	resolutionScale = 1,
	closedBottom = false,
	followPointer = false,
	rimPoint,
	progress
}: EdgeSurfaceProps) {
	const surfaceRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const pointer = useRef<Point | null>(null);
	const light = useRef<RimLight & { pointer?: Point | null }>({});
	light.current = { rimPoint, progress, pointer: followPointer ? pointer.current : undefined };
	const rim = useRef<ReturnType<typeof attachRim> | null>(null);
	const showFlares = !closedBottom && flares;

	useLayoutEffect(() => {
		if (!reflective) return;
		rim.current = attachRim(
			surfaceRef.current!,
			canvasRef.current!,
			{ edge, flares: showFlares, closed: closedBottom, resolutionScale },
			light
		);
		return () => {
			rim.current?.stop();
			rim.current = null;
		};
	}, [edge, showFlares, closedBottom, reflective, resolutionScale]);

	useLayoutEffect(
		() => rim.current?.relight(),
		[rimPoint?.x, rimPoint?.y, progress, followPointer]
	);

	// It only writes down where the pointer is: the rim looks at it 30 times a second at most,
	// and not at all while it does not move.
	useEffect(() => {
		if (!reflective || !followPointer) return;
		const put = (at: Point | null) => {
			pointer.current = light.current.pointer = at;
			rim.current?.relight();
		};
		const move = (e: PointerEvent) => put({ x: e.clientX, y: e.clientY });
		const leave = () => put(null);
		const page = document.documentElement;
		window.addEventListener("pointermove", move, { passive: true });
		page.addEventListener("pointerleave", leave);
		return () => {
			window.removeEventListener("pointermove", move);
			page.removeEventListener("pointerleave", leave);
			pointer.current = null;
		};
	}, [reflective, followPointer]);

	return (
		<div
			ref={surfaceRef}
			className={`edge-surface edge-surface--${edge}${showFlares ? (showFlares === true ? " show-flares" : ` show-flare-${showFlares}`) : ""}`}
			aria-hidden="true"
		>
			{(edge === "top" || edge === "bottom") && <LiveBackground />}
			<span className="edge-surface-flare edge-surface-flare--start" />
			<span className="edge-surface-flare edge-surface-flare--end" />
			{/* It starts with no size of its own, instead of 300 by 150. */}
			{reflective && <canvas ref={canvasRef} width={0} height={0} className="edge-surface-rim" />}
		</div>
	);
}
