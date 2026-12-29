import { useLayoutEffect, useRef, type RefObject } from "react";
import { edgeSurfaceContour, resolveCornerRadius, type CornerRadius } from "./edgeSurfaceContour";
import "./EdgeSurface.css";
// The overlay draws without components/Motion, which is who brings it to the other windows.
import "./Motion.css";

type Edge = "top" | "bottom" | "left" | "right";

/** What moves over the rim without changing its shape. */
interface RimLight {
	/** Where a light over the rim is, in CSS px from the corner of the surface (which
	 * starts 13 px before the pill). Null: only the still reflection. */
	rimPoint?: { x: number; y: number } | null;
	/** From 0 to 1, how much of the rim is lit with the accent. Null: none. */
	progress?: number | null;
}

interface EdgeSurfaceProps extends RimLight {
	/** The screen edge the surface hangs from. */
	edge: Edge;
	/** Show the concave flares that bridge the pill to the edge. */
	flares?: boolean;
	/** Draw one continuous reflective contour around the surface. */
	reflective?: boolean;
	/** UI zoom/scale, in addition to the monitor's device pixel ratio. */
	resolutionScale?: number;
	/** It floats: the rim goes around the side of the screen edge too, and there are no flares. */
	closedBottom?: boolean;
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
	flares: boolean,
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

interface RimShape {
	edge: "top" | "bottom";
	flares: boolean;
	closed: boolean;
	resolutionScale: number;
}

/** Keeps the reflective contour of a surface drawn on its canvas. */
export function attachRim(
	surface: HTMLElement,
	canvas: HTMLCanvasElement,
	{ edge, flares, closed, resolutionScale }: RimShape,
	light: RefObject<RimLight>
) {
	const parent = surface.parentElement!;
	const context = canvas.getContext("2d");
	if (!context) return null;
	let [width, height] = [0, 0];
	/** What changed since it was drawn: the shape, or its colors and lights. */
	let [shape, tone] = [true, true];
	let tonedAt = -Infinity;
	/** The color of the notch is on its way to another one. */
	let fading = false;
	let resized = false;

	let colors: string[] = [];
	let lit: RimLight = {};
	let drawn = "";
	let contour = "";
	let path = new Path2D();
	let length = 0;
	let backedRatio = 0;
	/** The corner of the canvas that has something on it, in its own pixels. */
	let painted = [canvas.width, canvas.height];
	let rest: ReturnType<typeof setTimeout> | undefined;

	const back = (w: number, h: number, ratio: number) => {
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
			painted = [0, 0];
		}
		backedRatio = ratio;
		canvas.style.width = `${w / ratio}px`;
		canvas.style.height = `${h / ratio}px`;
	};

	const strokePath = () => {
		const [line, side, highlight, specular, accent] = colors;
		const { rimPoint, progress } = lit;
		context.save();
		if (edge === "bottom") {
			context.translate(0, height);
			context.scale(1, -1);
		}
		const reflection = context.createLinearGradient(0, 0, 0, height);
		reflection.addColorStop(0, line);
		reflection.addColorStop(0.45, side);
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
			const y = edge === "bottom" ? height - rimPoint.y : rimPoint.y;
			const spot = context.createRadialGradient(rimPoint.x, y, 0, rimPoint.x, y, LIGHT_REACH);
			spot.addColorStop(0, specular);
			spot.addColorStop(1, `rgb(from ${specular} r g b / 0)`);
			context.strokeStyle = spot;
			context.lineWidth = 3;
			context.stroke(path);
		}
		if (progress != null) {
			if (!length) {
				const probe = document.createElementNS("http://www.w3.org/2000/svg", "path");
				probe.setAttribute("d", contour);
				length = probe.getTotalLength();
			}
			context.setLineDash([length * Math.min(1, Math.max(0, progress)), length]);
			context.strokeStyle = accent;
			context.lineWidth = 4;
			context.stroke(path);
		}
		context.restore();
	};

	/** The rim fades out along the flares. */
	const fadeFlares = () => {
		const fade = context.createLinearGradient(0, 0, width, 0);
		fade.addColorStop(0, "transparent");
		fade.addColorStop(13 / width, "white");
		fade.addColorStop(1 - 13 / width, "white");
		fade.addColorStop(1, "transparent");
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

	const isToneDue = (now: number) => (tone || fading) && now - tonedAt >= TONE_MS;

	const draw = (now: number) => {
		shape = false;
		if (!(width > 26 && height > 0)) return;
		if (isToneDue(now)) {
			const style = getComputedStyle(surface);
			colors = [
				"--surface-line",
				"--surface-side-light",
				"--surface-highlight",
				"--rim-specular",
				"--accent"
			].map((name) => style.getPropertyValue(name).trim() || "transparent");
			lit = light.current;
			tone = false;
			tonedAt = now;
		}
		const corners = getComputedStyle(parent);
		// Percentages reference the pill; the surface extends 13px past each side.
		const radii = [
			corners.borderTopLeftRadius,
			corners.borderTopRightRadius,
			corners.borderBottomLeftRadius,
			corners.borderBottomRightRadius
		].map((value) => resolveCornerRadius(value, width - 26, height));
		const ratio = window.devicePixelRatio * Math.max(1, resolutionScale);
		const outline = rimContour(width, height, radii, edge, flares, closed);
		const { rimPoint, progress } = lit;
		const next = [outline, ratio, ...colors, rimPoint?.x, rimPoint?.y, progress].join("|");
		if (next === drawn) return;
		drawn = next;
		if (outline !== contour) {
			contour = outline;
			path = new Path2D(contour);
			length = 0;
		}

		const w = Math.ceil((width * ratio) / BLOCK) * BLOCK;
		const h = Math.ceil((height * ratio) / BLOCK) * BLOCK;
		if (w > canvas.width || h > canvas.height || ratio !== backedRatio)
			back(Math.max(w, canvas.width), Math.max(h, canvas.height), ratio);
		context.setTransform(1, 0, 0, 1, 0, 0);
		context.clearRect(0, 0, painted[0], painted[1]);
		painted = [Math.ceil(width * ratio), Math.ceil(height * ratio)];
		context.setTransform(ratio, 0, 0, ratio, 0, 0);
		strokePath();
		if (flares && !closed) fadeFlares();

		clearTimeout(rest);
		if (w * h < (canvas.width * canvas.height) / 2)
			rest = setTimeout(() => {
				back(w, h, ratio);
				drawn = "";
				draw(performance.now());
			}, REST_MS);
	};

	const painter: Painter = (now) => {
		// While the size changes it is drawn by the observer, once laid out.
		if (resized) {
			resized = false;
			return true;
		}
		if (!shape && !isToneDue(now)) return tone || fading;
		draw(now);
		// One more: Motion writes its next value before this frame, and it is drawn in it.
		return true;
	};
	const change = (what: { shape?: boolean; tone?: boolean }) => {
		shape ||= what.shape ?? false;
		tone ||= what.tone ?? false;
		wake(painter);
	};

	// A new size is drawn after layout and before paint, in the same frame. Moving or
	// fading the surface measures and draws nothing.
	const resize = new ResizeObserver(([{ contentRect }]) => {
		({ width, height } = contentRect);
		resized = true;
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
		relight: () => change({ tone: true }),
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

/** The fill and flares remain CSS; only the reflective contour is rasterized. */
export function EdgeSurface({
	edge,
	flares = true,
	reflective = false,
	resolutionScale = 1,
	closedBottom = false,
	rimPoint,
	progress
}: EdgeSurfaceProps) {
	const surfaceRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const light = useRef<RimLight>({});
	light.current = { rimPoint, progress };
	const rim = useRef<ReturnType<typeof attachRim> | null>(null);
	const showFlares = flares && !closedBottom;

	useLayoutEffect(() => {
		if (!reflective || (edge !== "top" && edge !== "bottom")) return;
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

	useLayoutEffect(() => rim.current?.relight(), [rimPoint?.x, rimPoint?.y, progress]);

	return (
		<div
			ref={surfaceRef}
			className={`edge-surface edge-surface--${edge}${showFlares ? " show-flares" : ""}`}
			aria-hidden="true"
		>
			<span className="edge-surface-anim">
				<span />
			</span>
			<span className="edge-surface-flare edge-surface-flare--start" />
			<span className="edge-surface-flare edge-surface-flare--end" />
			{/* It starts with no size of its own, instead of 300 by 150. */}
			{reflective && <canvas ref={canvasRef} width={0} height={0} className="edge-surface-rim" />}
		</div>
	);
}
