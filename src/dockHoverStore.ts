import { useEffect, useRef, useSyncExternalStore, type DependencyList } from "react";

/** The icon under the pointer, outside React: passing over the bar draws the icon that is
 * left and the one that is entered, and not the whole Dock. */
let hovered: string | null = null;
/** Something of the bar is open or moving: no icon says its name. */
let quiet = false;
const watchers = new Set<() => void>();

const tell = () => [...watchers].forEach((watcher) => watcher());
const watch = (watcher: () => void) => {
	watchers.add(watcher);
	return () => void watchers.delete(watcher);
};

export function hoverDockItem(id: string | null) {
	if (id === hovered) return;
	hovered = id;
	tell();
}

export function quietDockNames(next: boolean) {
	if (next === quiet) return;
	quiet = next;
	tell();
}

/** Whether the pointer rests on it and nothing covers its name. */
export const useIsDockItemHovered = (id: string) =>
	useSyncExternalStore(watch, () => hovered === id && !quiet);

/** `useEffect` with the icon under the pointer as one more dependency, which does not draw
 * the component again when it changes. */
export function useHoverEffect(
	effect: (id: string | null) => void | (() => void),
	deps: DependencyList
) {
	const latest = useRef(effect);
	latest.current = effect;
	useEffect(() => {
		let shown = hovered;
		let clean = latest.current(shown);
		const stop = watch(() => {
			if (hovered === shown) return;
			shown = hovered;
			clean?.();
			clean = latest.current(shown);
		});
		return () => {
			stop();
			clean?.();
		};
	}, deps);
}
