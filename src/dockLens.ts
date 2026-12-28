/**
 * Dock magnification ("lupa"): icons near the pointer grow from their base.
 * The math is pure; `createDockLens` applies it through the CSS `scale`
 * property, which adds up with the transforms Framer Motion writes.
 */

/** Largest scale an icon reaches under the pointer. */
const LENS_PEAK = 1.35;
/** Distance from the pointer, in CSS px, where the effect fades out. */
export const LENS_REACH = 120;
/** CSS px the largest icon (36 px, with 8 px of padding above) sticks out of the bar. */
export const LENS_OVERFLOW = Math.ceil(36 * (LENS_PEAK - 1) - 8);

/** Time constants, in ms, of the lens opening or closing and of its follow. */
const OPEN_MS = 65;
const FOLLOW_MS = 26;

/** Scale of an icon whose centre is `distance` px from the pointer: 1 + 0.35·cos²(π/2·d/120). */
export function lensScale(distance: number): number {
	const d = Math.abs(distance);
	if (!(d < LENS_REACH)) return 1;
	return 1 + (LENS_PEAK - 1) * Math.cos((Math.PI / 2) * (d / LENS_REACH)) ** 2;
}

export interface LensState {
	/** The x the lens is centred on. */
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

/** Magnifies the dock's icons. Frames are drawn only while something changes:
 * a still pointer, inside or outside, costs nothing. */
export function createDockLens(dock: () => HTMLElement | null) {
	let state: LensState = { x: 0, strength: 0 };
	let pointer: number | null = null;
	let frame = 0;
	let last = 0;

	const draw = (now: number) => {
		const next = lensFrame(state, pointer, last ? now - last : 16);
		const icons = [...(dock()?.querySelectorAll<HTMLElement>(".dock-icon") ?? [])];
		// Every measurement first and every change after, so a frame lays out once.
		// The wrapper around the icon never grows, so its centre is steady.
		const scales = icons.map((icon) => {
			const wrapper = icon.parentElement!;
			const box = wrapper.getBoundingClientRect();
			// In a row that shrank to fit, the lens reaches as many icons as in any other.
			const distance = ((box.left + box.width / 2 - next.x) * 36) / wrapper.offsetWidth;
			return 1 + (lensScale(distance) - 1) * next.strength;
		});
		icons.forEach((icon, i) => {
			icon.style.scale = scales[i] === 1 ? "" : scales[i].toFixed(4);
		});
		const settled = next.x === state.x && next.strength === state.strength;
		state = next;
		last = settled ? 0 : now;
		frame = settled ? 0 : requestAnimationFrame(draw);
	};
	const wake = () => {
		frame ||= requestAnimationFrame(draw);
	};

	return {
		/** The pointer is over the dock, at window position `x`. */
		move(x: number) {
			pointer = x;
			wake();
		},
		/** The pointer left, or it is dragging an icon. */
		leave() {
			pointer = null;
			if (state.strength > 0) wake();
		},
		/** The icons moved under a pointer that is still. */
		refresh() {
			if (pointer !== null) wake();
		},
		stop() {
			cancelAnimationFrame(frame);
			frame = last = 0;
			pointer = null;
			state = { x: 0, strength: 0 };
			dock()
				?.querySelectorAll<HTMLElement>(".dock-icon")
				.forEach((icon) => (icon.style.scale = ""));
		}
	};
}
