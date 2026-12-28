import { useLayoutEffect, useRef, type DependencyList, type RefObject } from "react";

export const GLIDE = { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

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
