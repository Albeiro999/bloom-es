// When the world is drawn: as often as the screen can while something moves, a few times
// a second while the visitor reads, and never where nobody sees it.

/** Between two drawings at rest, in milliseconds: some 14 a second. */
export const REST = 1000 / 15;
/** How long it goes on at full pace after the last thing that moved. */
export const GRACE = 1000;

/**
 * `draw` hears whether it comes after a wait, which is not a slow frame. `busy` says if
 * something moves by itself, and `gap` how far apart the frames are when the page does not.
 * Returns what brings it back to full pace.
 */
export function startPace(
	draw: (waited: boolean) => void,
	busy: () => boolean,
	gap: () => number
): () => void {
	let frame = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let until = 0;
	let drawn = -Infinity;
	let place = -1;
	let waited = false;

	const ask = () => {
		frame ||= requestAnimationFrame(tick);
	};
	const tick = (time: number) => {
		frame = 0;
		const moved = scrollY !== place;
		if (!moved && time - drawn < gap()) return ask();
		if (moved || busy()) until = time + GRACE;
		const [after, rest] = [waited, time >= until];
		waited = rest;
		if (rest) timer = setTimeout(ask, REST);
		else ask();
		drawn = time;
		place = scrollY;
		draw(after);
	};
	const wake = () => {
		if (document.hidden) return;
		until = performance.now() + GRACE;
		clearTimeout(timer);
		ask();
	};
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) return wake();
		cancelAnimationFrame(frame);
		clearTimeout(timer);
		frame = 0;
		waited = true;
	});
	for (const kind of ["scroll", "resize", "pointermove", "pointerdown"])
		addEventListener(kind, wake, { passive: true });
	wake();
	return wake;
}
