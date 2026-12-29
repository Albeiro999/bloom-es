/** A rectangle in a window's CSS pixels, as `set_window_region` takes it. */
export interface RegionRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** An earlier region kept until an animation away from it has settled. */
export interface HeldRegion {
	rects: RegionRect[];
	until: number;
}

export interface RegionState {
	key: string;
	current: RegionRect[];
	held: HeldRegion[];
}

export function padRect(rect: RegionRect, pad: number): RegionRect {
	return {
		x: rect.x - pad,
		y: rect.y - pad,
		width: rect.width + pad * 2,
		height: rect.height + pad * 2
	};
}

/** The box that holds them all. */
export function unionRect(rects: RegionRect[]): RegionRect {
	const x = Math.min(...rects.map((r) => r.x));
	const y = Math.min(...rects.map((r) => r.y));
	return {
		x,
		y,
		width: Math.max(...rects.map((r) => r.x + r.width)) - x,
		height: Math.max(...rects.map((r) => r.y + r.height)) - y
	};
}

/**
 * A box as rows, with its lower corners rounded. Its upper ones too, or, if it hangs from
 * the edge of the screen, the curve of `flare` px that goes out from each. Windows paints its
 * glass (C-27) in the whole region: a plain box would show it past the corners.
 */
export function roundedRows(
	rect: RegionRect,
	radius: number,
	top: "round" | { flare: number }
): RegionRect[] {
	const { x, y, width, height } = rect;
	const round = top === "round";
	const r = Math.floor(Math.min(radius, width / 2, round ? height / 2 : height));
	const above = round ? r : 0;
	const rows = [{ x, y: y + above, width, height: height - above - r }];
	// What an arc of `size` leaves out of its square, from its edge inwards.
	const outside = (size: number, i: number) => size - Math.sqrt(size ** 2 - (size - i - 0.5) ** 2);
	const row = (at: number, inset: number) =>
		rows.push({ x: x + inset, y: at, width: width - inset * 2, height: 1 });
	for (let i = 0; i < r; i++) {
		row(y + height - i - 1, outside(r, i));
		if (round) row(y + i, outside(r, i));
	}
	if (!round) for (let i = 0; i < Math.floor(top.flare); i++) row(y + i, -outside(top.flare, i));
	return rows;
}

/** Whole pixels, rounded outwards; null if nothing of it is inside the window. */
export function clipToWindow(rect: RegionRect, width: number, height: number): RegionRect | null {
	const left = Math.max(0, Math.floor(rect.x));
	const top = Math.max(0, Math.floor(rect.y));
	const right = Math.min(width, Math.ceil(rect.x + rect.width));
	const bottom = Math.min(height, Math.ceil(rect.y + rect.height));
	if (right <= left || bottom <= top) return null;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

export type IslandPosition = "left" | "center" | "right";
export const parseIslandPosition = (raw: unknown): IslandPosition =>
	raw === "left" || raw === "right" ? raw : "center";
/** CSS px from its position, to the right when positive. */
export const parseIslandOffset = (raw: unknown): number => {
	const offset = Number(raw);
	return Number.isFinite(offset) ? Math.min(400, Math.max(-400, Math.round(offset))) : 0;
};

/**
 * How far from the middle of the window the middle of the pill is, in the Island's own px
 * (before its zoom). The drawing, the bubbles and the region all come out of this number.
 * `beside` is what has to fit between each side of the pill and that of the window; where
 * not everything fits, it is in the middle.
 */
export function islandShift(
	windowWidth: number,
	pillWidth: number,
	{ position, offset }: { position: IslandPosition; offset: number },
	beside: { left: number; right: number }
): number {
	const free = (windowWidth - pillWidth) / 2;
	const [least, most] = [beside.left - free, free - beside.right];
	if (least > most) return 0;
	const start = position === "left" ? least : position === "right" ? most : 0;
	return Math.round(Math.min(most, Math.max(least, start + offset)));
}

/** What the rim of a pill that floats paints over its box. */
const RIM = 2;

/**
 * The notch pill's box in window CSS px, from the size and offset it is
 * animating toward. The pill hangs from the top edge, or floats below it, `shift` px
 * away from the middle (see [`islandShift`]); `pad` covers its shadow and the edge
 * flares beside it.
 */
export function notchPillBox(
	windowWidth: number,
	scale: number,
	targetY: number,
	targetWidth: number,
	targetHeight: number,
	pad: number,
	shift = 0
): RegionRect {
	const width = targetWidth * scale;
	const above = targetY > 0 ? RIM : 0;
	return {
		x: (windowWidth - width) / 2 + shift * scale - pad * scale,
		y: (targetY - above) * scale,
		width: width + pad * 2 * scale,
		height: (targetHeight + above + pad) * scale
	};
}

/**
 * Calls `callback` whenever the window's device pixel ratio (the display
 * scale) changes. Returns a function that stops listening.
 */
export function onPixelRatioChange(callback: () => void): () => void {
	let query: MediaQueryList | null = null;
	const changed = () => {
		watch();
		callback();
	};
	// A resolution query only matches the ratio it was made for, so each
	// change re-arms it for the new one.
	const watch = () => {
		query?.removeEventListener("change", changed);
		query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
		query.addEventListener("change", changed);
	};
	watch();
	return () => query?.removeEventListener("change", changed);
}

/**
 * Boxes for elements matching each selector, padded per selector for the
 * shadow or glow they paint outside themselves.
 */
export function measureElements(selectors: [string, number][]): RegionRect[] {
	return selectors.flatMap(([selector, pad]) =>
		Array.from(document.querySelectorAll(selector)).map((el) => {
			const r = el.getBoundingClientRect();
			return padRect({ x: r.left, y: r.top, width: r.width, height: r.height }, pad);
		})
	);
}

/**
 * Boxes for elements matching each selector at their layout position, padded
 * per selector. Unlike [`measureElements`], this ignores an inline transform:
 * an element that animates in by scaling or sliding (an activity bubble) sits
 * at a smaller, offset box until its animation settles, and a window region
 * measured from that box clips the rest of it as it grows into place. Clearing
 * the transform only for the read measures where the element lands, and the
 * transform is restored before the browser can paint the cleared state.
 */
export function measureLayoutElements(selectors: [string, number][]): RegionRect[] {
	return selectors.flatMap(([selector, pad]) =>
		Array.from(document.querySelectorAll<HTMLElement>(selector)).map((el) => {
			const transform = el.style.transform;
			if (transform) el.style.transform = "none";
			const r = el.getBoundingClientRect();
			if (transform) el.style.transform = transform;
			return padRect({ x: r.left, y: r.top, width: r.width, height: r.height }, pad);
		})
	);
}

/**
 * Feeds the rectangles a window needs into `nextRegion` and calls `send` with
 * the region whenever it changes, recomputing on its own when a held region
 * expires or the display scale changes. Rectangles are clipped to the window
 * first. `dispose` lets go of its timer and its listener; a later call takes
 * them up again.
 */
export function createRegionSender(send: (rects: RegionRect[]) => void, holdMs = 700) {
	let state: RegionState = { key: "", current: [], held: [] };
	let latest: RegionRect[] = [];
	let timer: ReturnType<typeof setTimeout> | null = null;
	let stopListening: (() => void) | null = null;
	const update = (wanted: RegionRect[]) => {
		stopListening ??= onPixelRatioChange(() => update(latest));
		latest = wanted;
		const current = wanted
			.map((r) => clipToWindow(r, window.innerWidth, window.innerHeight))
			.filter((r): r is RegionRect => r !== null);
		const next = nextRegion(state, current, performance.now(), holdMs, window.devicePixelRatio);
		state = next.state;
		if (next.changed) send(next.rects);
		if (timer) clearTimeout(timer);
		timer =
			next.nextExpiry === null
				? null
				: setTimeout(() => update(latest), next.nextExpiry - performance.now() + 5);
	};
	const dispose = () => {
		if (timer) clearTimeout(timer);
		timer = null;
		stopListening?.();
		stopListening = null;
	};
	return Object.assign(update, { dispose });
}

function regionKey(rects: RegionRect[]): string {
	return rects.map((r) => `${r.x},${r.y},${r.width},${r.height}`).join(";");
}

/**
 * Folds the rectangles the window needs now into its region. A region that
 * grows takes effect at once; when it shrinks, the previous rectangles are
 * held for `holdMs` so an animation leaving them isn't clipped. `changed` says
 * whether the region to send differs from the last one, and `nextExpiry` when
 * a held region runs out and the region should be recomputed. The backend
 * turns the rectangles into physical pixels, so a change of `pixelRatio`
 * (the display scale) also counts as a change.
 */
export function nextRegion(
	state: RegionState,
	current: RegionRect[],
	now: number,
	holdMs: number,
	pixelRatio = 1
): { state: RegionState; rects: RegionRect[]; changed: boolean; nextExpiry: number | null } {
	let held = state.held;
	if (state.current.length > 0 && regionKey(current) !== regionKey(state.current)) {
		held = [...held, { rects: state.current, until: now + holdMs }];
	}
	held = held.filter((h) => h.until > now);
	const rects = [...current, ...held.flatMap((h) => h.rects)];
	const key = `${pixelRatio}|${regionKey(rects)}`;
	const nextExpiry = held.length > 0 ? Math.min(...held.map((h) => h.until)) : null;
	return {
		state: { key, current, held },
		rects,
		changed: key !== state.key,
		nextExpiry
	};
}
