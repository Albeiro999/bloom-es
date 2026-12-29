import {
	useLayoutEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
	type DependencyList,
	type RefObject
} from "react";
import { RECIPE_KEY, readRecipe } from "../lookEngine";
import { MOTION_KEY, motionReduced, springsOf } from "../motion";
import { subscribeSetting } from "./settingsBus";

export const GLIDE = { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

export const reducedMotion = motionReduced;

const watchMotion = (changed: () => void) => {
	const stops = [RECIPE_KEY, MOTION_KEY].map((key) => subscribeSetting(key, changed));
	return () => stops.forEach((stop) => stop());
};
const motionNow = () => readRecipe().motion;

/** The springs of the chosen motion, for what says its own `transition`. */
export function useSprings() {
	const profile = useSyncExternalStore(watchMotion, motionNow);
	return useMemo(() => springsOf(profile), [profile]);
}

/** Travel, in px, that makes two fingers on a touchpad or a tilted wheel a swipe. */
export const SWIPE_PX = 60;
/** Without events for this long, the hand and its inertia are done. */
const SWIPE_REST_MS = 160;
/** So slow, what is left of the inertia no longer adds up to another swipe. */
const SWIPE_DECAYED_PX = 3;

/**
 * Turns the deltas of a wheel into one step per gesture: -1 or 1 once they add up to
 * `threshold`, and then nothing until they fade out. A Precision Touchpad keeps sending
 * them for a second after the fingers leave.
 */
export function createSwipe(threshold = SWIPE_PX) {
	let travel = 0;
	let last = -Infinity;
	let locked = false;
	return (delta: number, now = performance.now()): -1 | 0 | 1 => {
		if (now - last > SWIPE_REST_MS) {
			travel = 0;
			locked = false;
		}
		last = now;
		if (locked) {
			locked = Math.abs(delta) > SWIPE_DECAYED_PX;
			return 0;
		}
		// Going back starts again.
		if (delta * travel < 0) travel = 0;
		travel += delta;
		if (Math.abs(travel) < threshold) return 0;
		const step = travel > 0 ? 1 : -1;
		travel = 0;
		locked = true;
		return step;
	};
}

/** Where it rests in the window, whatever its transforms say meanwhile. */
export function restingPlace(element: HTMLElement): [x: number, y: number] {
	let [x, y] = [0, 0];
	for (let at: HTMLElement | null = element; at; at = at.offsetParent as HTMLElement | null) {
		x += at.offsetLeft;
		y += at.offsetTop;
	}
	return [x, y];
}

/**
 * What changes place in a row or a list slides to the new one, when `deps` change. It
 * uses the CSS `translate`, which adds to the transforms Framer Motion writes. One with
 * `data-dragged` is left alone: it goes with the pointer.
 */
export function useFlip(
	root: RefObject<HTMLElement | null>,
	selector: string,
	deps: DependencyList,
	onRest?: () => void
) {
	const places = useRef(new Map<Element, [number, number]>());
	useLayoutEffect(() => {
		const before = places.current;
		places.current = new Map();
		const still = reducedMotion();
		let last: Animation | undefined;
		for (const element of root.current?.querySelectorAll<HTMLElement>(selector) ?? []) {
			const place = restingPlace(element);
			places.current.set(element, place);
			const from = before.get(element);
			if (!from || still || element.dataset.dragged !== undefined) continue;
			const [x, y] = [from[0] - place[0], from[1] - place[1]];
			if (Math.abs(x) + Math.abs(y) < 1) continue;
			// It may still be sliding from before: it goes on from there. "none" gives NaN.
			const [onX, onY] = getComputedStyle(element).translate.split(" ").map(parseFloat);
			last = element.animate(
				{ translate: [`${x + (onX || 0)}px ${y + (onY || 0)}px`, "0px 0px"] },
				GLIDE
			);
		}
		if (last && onRest) last.onfinish = onRest;
	}, deps);
}
