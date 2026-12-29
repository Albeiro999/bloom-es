/** The extras of the player: the sleep timer, the jumps of a podcast and the care of OLED screens. */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

/** What matters here of `MediaInfo` (services.rs), which comes in `media-update`. */
export interface MediaNow {
	title: string;
	artist: string;
	has_media: boolean;
	is_playing: boolean;
	position_ms?: number;
	duration_ms?: number;
	/** When `position_ms` was read: a song that goes on is not announced again. */
	position_updated_at?: number;
}

/** Where it is by now. */
export function positionNow(media: MediaNow, now = Date.now()): number {
	const since =
		media.is_playing && media.position_updated_at
			? Math.max(0, now - media.position_updated_at)
			: 0;
	return Math.min((media.position_ms ?? 0) + since, media.duration_ms || Infinity);
}

const timeLeft = (media: MediaNow) => (media.duration_ms ?? 0) - positionNow(media);

// ─── Podcasts ────────────────────────────────────────────────────────────

/** Longer than this it is a podcast, a talk or a film: it has jumps and the time left. */
const LONG_MS = 600_000;
export const isLong = (media: Pick<MediaNow, "duration_ms">) => (media.duration_ms ?? 0) > LONG_MS;

export const SKIP_BACK_MS = -10_000;
export const SKIP_FORWARD_MS = 30_000;

/** Where a jump lands, without leaving it. */
export function skipTarget(media: MediaNow, by: number, now = Date.now()): number {
	return Math.max(0, Math.min(positionNow(media, now) + by, media.duration_ms || Infinity));
}

// ─── Sleep timer ─────────────────────────────────────────────────────────

/** `track`: when what plays ends. The rest, in minutes. */
export const SLEEP_CHOICES = ["track", 15, 30, 60] as const;
export type SleepChoice = (typeof SLEEP_CHOICES)[number];
export interface SleepState {
	choice: SleepChoice;
	/** `null` for `track`: it is up to the song. */
	endsAt: number | null;
}

/** It pauses this much before the end, so the next song does not get to sound. */
const BEFORE_END_MS = 400;
/** A song that changes with no more than this left ended by itself. */
const ENDING_MS = 5_000;

/**
 * `watch`: calls back with each change of what plays, until what it returns is called.
 * Bloom only knows how to play or pause, so `pause` is not called on what is already paused.
 */
export function createSleepTimer(
	watch: (seen: (media: MediaNow) => void) => () => void,
	pause: () => void
) {
	let state: SleepState | null = null;
	let media: MediaNow;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let unwatch = () => {};
	const listeners = new Set<() => void>();
	const change = (next: SleepState | null) => {
		state = next;
		for (const listener of listeners) listener();
	};

	const cancel = () => {
		clearTimeout(timer);
		unwatch();
		unwatch = () => {};
		if (state) change(null);
	};
	const finish = () => {
		cancel();
		if (media.is_playing) pause();
	};
	const waitForEnd = () => {
		clearTimeout(timer);
		if (!media.is_playing || !media.duration_ms) return;
		timer = setTimeout(finish, Math.max(0, timeLeft(media) - BEFORE_END_MS));
	};

	const seen = (next: MediaNow) => {
		const before = media;
		const ended = !before.duration_ms || timeLeft(before) < ENDING_MS;
		media = next;
		if (state?.choice !== "track") return;
		if (!next.has_media) cancel();
		// Skipped by hand, the timer goes on with the song that was chosen.
		else if (ended && (next.title !== before.title || next.artist !== before.artist)) finish();
		else waitForEnd();
	};

	return {
		get: () => state,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		set(choice: SleepChoice, now: MediaNow) {
			cancel();
			media = now;
			unwatch = watch(seen);
			if (choice === "track") waitForEnd();
			else timer = setTimeout(finish, choice * 60_000);
			change({ choice, endsAt: choice === "track" ? null : Date.now() + choice * 60_000 });
		},
		cancel
	};
}

/** The one of this window. It goes on with the player closed. */
export const sleepTimer = createSleepTimer(
	(seen) => {
		const stop = listen<MediaNow | null>("media-update", ({ payload }) => {
			if (payload) seen(payload);
		});
		return () => void stop.then((unlisten) => unlisten());
	},
	() => void invoke("media_play_pause").catch(() => {})
);

// ─── OLED ────────────────────────────────────────────────────────────────

/** A walk around the place of the element, a pixel or two at a time. */
const WALK = [
	[0, 0],
	[1, 1],
	[2, 0],
	[1, -1],
	[0, -2],
	[-1, -1],
	[-2, 0],
	[-1, 1]
] as const;

/** Where each step leaves it. What hangs from an edge of the screen only moves into that edge:
 * the other way, a line of the wallpaper would show in between. */
export function shiftAt(step: number, edge?: "top" | "bottom"): [x: number, y: number] {
	const [x, y] = WALK[step % WALK.length];
	if (!edge) return [x, y];
	return [x, y && Math.abs(y) * (edge === "top" ? -1 : 1)];
}

/**
 * Moves something that is always on screen by 1 or 2 px every few minutes, so an OLED panel does
 * not keep its shape. Never under the pointer. Goes by CSS `translate`, apart from any
 * `transform`. Returns how to stop, which leaves it in its place.
 */
export function oledPixelShift(
	element: HTMLElement,
	{ edge, everyMs = 180_000 }: { edge?: "top" | "bottom"; everyMs?: number } = {}
): () => void {
	let step = 0;
	const timer = setInterval(() => {
		if (element.matches(":hover")) return;
		const [x, y] = shiftAt(++step, edge);
		element.style.translate = `${x}px ${y}px`;
	}, everyMs);
	return () => {
		clearInterval(timer);
		element.style.translate = "";
	};
}
