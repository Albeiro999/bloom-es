import type { DockSide } from "./dockGeometry";

/**
 * Dock magnification ("lupa"): icons near the pointer grow from their base, and the
 * others make room for them. The math is pure; `createDockLens` applies it through the
 * CSS `translate` and `scale` properties, which add up with the transforms Framer
 * Motion writes and never lay anything out.
 */

/** `wave`: they grow, and the row opens. `pop-lift`: the one under the pointer rises.
 * `flat-glow`: nothing moves, they light up. */
export const LENS_MODES = ["wave", "pop-lift", "flat-glow"] as const;
export type LensMode = (typeof LENS_MODES)[number];

export interface LensOptions {
	mode: LensMode;
	/** Largest scale an icon reaches under the pointer, from 1.1 to 1.8. */
	peak: number;
}

/** Largest scale an icon reaches under the pointer, unless another one is asked for. */
const LENS_PEAK = 1.35;
export const LENS_DEFAULTS: LensOptions = { mode: "wave", peak: LENS_PEAK };
/** Distance from the pointer, in CSS px, where the effect fades out. */
export const LENS_REACH = 120;
/** The one of `pop-lift`: little more than the icon under the pointer. */
const LIFT_REACH = 56;
/** Of what an icon rises over the bar in `pop-lift`, the part it grows. The rest, it moves. */
const LIFT_GROWTH = 0.4;

/** A setting as options: what it does not say, or says wrong, is as it comes. */
export function parseLens(mode: string | null, peak: string | null): LensOptions {
	const scale = parseFloat(peak ?? "");
	return {
		mode: LENS_MODES.find((one) => one === mode) ?? LENS_DEFAULTS.mode,
		peak: Number.isNaN(scale) ? LENS_PEAK : Math.min(1.8, Math.max(1.1, scale))
	};
}

/** CSS px the largest icon (36 px, with 8 px of padding above) sticks out of the bar. */
export const lensOverflow = ({ mode, peak }: LensOptions) =>
	mode === "flat-glow" ? 0 : Math.max(0, Math.ceil(36 * (peak - 1) - 8));
export const LENS_OVERFLOW = lensOverflow(LENS_DEFAULTS);

/** Time constants, in ms, of the lens opening or closing and of its follow. */
const OPEN_MS = 65;
const FOLLOW_MS = 26;

/** How much of the effect reaches `distance` px from the pointer: cos²(π/2·d/reach). */
const falloff = (distance: number, reach: number) => {
	const d = Math.abs(distance);
	return d < reach ? Math.cos((Math.PI / 2) * (d / reach)) ** 2 : 0;
};

/** Scale of an icon whose centre is `distance` px from the pointer: 1 + 0.35·cos²(π/2·d/120). */
export const lensScale = (distance: number, peak = LENS_PEAK) =>
	1 + (peak - 1) * falloff(distance, LENS_REACH);

/** What is in the row, at rest. A divider has no width: it makes room, but does not grow. */
export interface LensItem {
	centre: number;
	width: number;
}

export interface LensPlace {
	scale: number;
	dx: number;
	dy: number;
	/** From 0 to 1, how lit it is. */
	glow: number;
}

/**
 * Where the lens leaves each thing of the row. An icon that grows takes
 * `width · (scale - 1)` more, and whatever is beyond it moves that much away.
 *
 * What is under the pointer stays under it: the row opens to both sides from there. So
 * the icon that is seen is always the one that takes the click, and the bar only gets
 * longer where the pointer is not. `before` and `after` are how much, on each side.
 */
export function lensLayout(
	items: readonly LensItem[],
	pointer: number,
	strength = 1,
	{ mode, peak }: LensOptions = LENS_DEFAULTS
): { places: LensPlace[]; before: number; after: number } {
	const reach = mode === "pop-lift" ? LIFT_REACH : LENS_REACH;
	const near = items.map(({ centre, width }) =>
		// In a row that shrank to fit, the lens reaches as many icons as in any other.
		width ? falloff(((centre - pointer) * 36) / width, reach) * strength : 0
	);
	const growth = mode === "flat-glow" ? 0 : (peak - 1) * (mode === "pop-lift" ? LIFT_GROWTH : 1);
	const grown = items.flatMap(({ centre, width }, i) =>
		near[i] && growth ? [{ left: centre - width / 2, width, extra: width * growth * near[i] }] : []
	);
	/** What the icons have grown up to a point of the row. */
	const opened = (x: number) =>
		grown.reduce(
			(sum, { left, width, extra }) => sum + extra * Math.min(1, Math.max(0, (x - left) / width)),
			0
		);
	const before = opened(pointer);
	return {
		places: items.map(({ centre, width }, i) => ({
			scale: 1 + growth * near[i],
			dx: grown.length ? opened(centre) - before : 0,
			dy: mode === "pop-lift" ? -width * (peak - 1) * (1 - LIFT_GROWTH) * near[i] : 0,
			glow: mode === "flat-glow" ? near[i] : 0
		})),
		before,
		after: opened(Infinity) - before
	};
}

export interface LensState {
	/** The point of the row the lens is centred on. */
	x: number;
	/** 0 at rest, 1 fully open. */
	strength: number;
}

/** Closes a share of the gap that depends on the time elapsed, so the motion is
 * the same at any refresh rate, and lands once the rest is too small to see. */
const approach = (from: number, to: number, elapsed: number, tau: number, unseen: number) =>
	Math.abs(to - from) < unseen ? to : to + (from - to) * Math.exp(-elapsed / tau);

/** The next frame of the lens, with the pointer at `pointer` (null: outside the dock). */
export function lensFrame(state: LensState, pointer: number | null, elapsed: number): LensState {
	if (pointer === null)
		return { x: state.x, strength: approach(state.strength, 0, elapsed, OPEN_MS, 0.003) };
	return {
		// It opens right where the pointer came in; only then does it follow it.
		x: state.strength === 0 ? pointer : approach(state.x, pointer, elapsed, FOLLOW_MS, 0.2),
		strength: approach(state.strength, 1, elapsed, OPEN_MS, 0.003)
	};
}

/** Something of the row, and what of it the lens moves. */
interface Placed extends LensItem {
	icon?: HTMLElement;
	/** The dots of its windows go with it. */
	dots?: HTMLElement | null;
	divider?: HTMLElement;
}

const px = (value: number) => `${value.toFixed(2)}px`;

/** Magnifies the dock's icons. Frames are drawn only while something changes:
 * a still pointer, inside or outside, costs nothing. */
export function createDockLens(
	dock: () => HTMLElement | null,
	options: LensOptions = LENS_DEFAULTS,
	/** Where the bar is: at a side of the screen the row goes from top to bottom. */
	side: DockSide = "bottom"
) {
	let state: LensState = { x: 0, strength: 0 };
	let pointer: number | null = null;
	let frame = 0;
	let last = 0;
	/** The wrapper around an icon never grows nor moves, so its centre is steady:
	 * measured once, and again when the row changes. */
	let row: Placed[] | null = null;
	/** The glass of the bar, which gets longer with the row, and its width. */
	let glass: { surface: HTMLElement; width: number } | null = null;

	const lengthOf = (element: HTMLElement) =>
		side === "bottom" ? element.offsetWidth : element.offsetHeight;

	const measure = () => {
		const surface = dock()?.querySelector<HTMLElement>(":scope > .edge-surface");
		glass = surface ? { surface, width: lengthOf(surface) } : null;
		return [...(dock()?.querySelectorAll<HTMLElement>(".dock-icon, .dock-app-divider") ?? [])].map(
			(element): Placed => {
				const divider = element.classList.contains("dock-app-divider");
				const still = divider ? element : element.parentElement!;
				const box = still.getBoundingClientRect();
				const centre =
					side === "bottom" ? box.left + box.width / 2 : box.top + box.height / 2;
				if (divider) {
					// The one that is measured is the one that moves.
					const moved = parseFloat(
						/translate[XY]\((.*?)px\)/.exec(element.style.transform)?.[1] ?? "0"
					);
					return { centre: centre - moved, width: 0, divider: element };
				}
				return {
					centre,
					width: lengthOf(still),
					icon: element,
					dots: still.querySelector<HTMLElement>(":scope > .window-dots")
				};
			}
		);
	};

	const rest = ({ icon, dots, divider }: Placed) => {
		if (icon) icon.style.translate = icon.style.scale = icon.style.filter = "";
		if (dots) dots.style.translate = "";
		if (divider) divider.style.transform = "";
	};

	const place = ({ icon, dots, divider, width }: Placed, { scale, dx, dy, glow }: LensPlace) => {
		if (divider)
			divider.style.transform = `${side === "bottom" ? "translateX" : "translateY"}(${px(dx)})`;
		if (!icon) return;
		// The row shrinks with `zoom`, which would shrink this too.
		const zoom = width / 36;
		// With its three values it is a translate3d: the icon gets a layer of its own.
		const [along, out] = [px(dx / zoom), px((side === "left" ? -dy : dy) / zoom)];
		icon.style.translate = side === "bottom" ? `${along} ${out} 0px` : `${out} ${along} 0px`;
		icon.style.scale = scale === 1 ? "" : scale.toFixed(4);
		icon.style.filter = glow ? `brightness(${(1 + 0.35 * glow).toFixed(3)})` : "";
		if (dots) dots.style.translate = side === "bottom" ? px(dx) : `0px ${px(dx)}`;
	};

	const stretch = (before: number, after: number) => {
		if (!glass) return;
		const { surface, width } = glass;
		const moved = px((after - before) / 2);
		const grown = (1 + (before + after) / width).toFixed(5);
		surface.style.translate =
			before === after ? "" : side === "bottom" ? moved : `0px ${moved}`;
		surface.style.scale =
			before + after === 0 ? "" : side === "bottom" ? `${grown} 1` : `1 ${grown}`;
	};

	const draw = (now: number) => {
		const next = lensFrame(state, pointer, last ? now - last : 16);
		row ??= measure();
		if (next.strength) {
			const { places, before, after } = lensLayout(row, next.x, next.strength, options);
			row.forEach((item, i) => place(item, places[i]));
			stretch(before, after);
		} else {
			row.forEach(rest);
			stretch(0, 0);
		}
		const settled = next.x === state.x && next.strength === state.strength;
		state = next;
		last = settled ? 0 : now;
		frame = settled ? 0 : requestAnimationFrame(draw);
	};
	const wake = () => {
		frame ||= requestAnimationFrame(draw);
	};

	return {
		/** Another mode, another size, or the bar at another side. */
		configure(next: LensOptions, at: DockSide = side) {
			options = next;
			if (at !== side) {
				side = at;
				row = null;
			}
			if (state.strength > 0) wake();
		},
		/** The pointer is over the dock, at window position `x` (its `y`, with the bar at a side). */
		move(x: number) {
			if (pointer === null) row = null;
			pointer = x;
			wake();
		},
		/** The pointer left, or it is dragging an icon. */
		leave() {
			pointer = null;
			if (state.strength > 0) wake();
		},
		/** The icons moved, or there are others. */
		refresh() {
			row = null;
			if (pointer !== null) wake();
		},
		stop() {
			cancelAnimationFrame(frame);
			frame = last = 0;
			pointer = null;
			state = { x: 0, strength: 0 };
			measure().forEach(rest);
			stretch(0, 0);
			row = glass = null;
		}
	};
}
