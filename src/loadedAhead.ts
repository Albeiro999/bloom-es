import { lazy, type ComponentType } from "react";

/** A lazy component and what brings it. Brought ahead, it shows at once: with a plain
 * lazy(), React keeps even an empty fallback for 300 ms the first time. */
export function loadedAhead<P>(load: () => Promise<ComponentType<P>>) {
	let ready: { default: ComponentType<P> } | undefined;
	const start = async () => (ready = { default: await load() });
	const now = { then: (use: (module: typeof ready) => void) => use(ready) };
	return [lazy(() => (ready ? (now as ReturnType<typeof start>) : start())), start] as const;
}
