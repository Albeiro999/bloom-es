// What the clipboard panel keeps: texts and images, some of them pinned.
import {
	CLIPBOARD_MAX_ENTRIES,
	pushEntry,
	searchEntries,
	type ClipEntry
} from "../clipboardHistory";
import type { Capture } from "./CaptureCard";

/** One copied text or image, never both. */
export interface RichClip {
	text?: string;
	image?: Capture;
	at: number;
	pinned: boolean;
}

export type ClipFilter = "all" | "texts" | "images";

/** As the backend; the pinned ones don't count. */
export const MAX_IMAGES = 10;

export function clipId(clip: RichClip): string {
	return clip.image ? `i:${clip.image.path}` : `t:${clip.text}`;
}

/** Drops the oldest of each kind over its limit. Pinned ones always stay. */
function capped(list: RichClip[]): RichClip[] {
	let texts = 0;
	let images = 0;
	const kept = list.filter((clip) => {
		if (clip.pinned) return true;
		return clip.image ? ++images <= MAX_IMAGES : ++texts <= CLIPBOARD_MAX_ENTRIES;
	});
	return kept.length === list.length ? list : kept;
}

function push(list: RichClip[], clip: RichClip): RichClip[] {
	const id = clipId(clip);
	const pinned = list.some((item) => clipId(item) === id && item.pinned);
	return capped([{ ...clip, pinned }, ...list.filter((item) => clipId(item) !== id)]);
}

export function pushText(list: RichClip[], text: string, now = Date.now()): RichClip[] {
	// Blank and too long texts are ignored, as pushEntry does.
	if (pushEntry([], text, now).length === 0) return list;
	return push(list, { text, at: now, pinned: false });
}

export function pushImage(list: RichClip[], image: Capture, now = Date.now()): RichClip[] {
	return push(list, { image, at: now, pinned: false });
}

export function togglePin(list: RichClip[], id: string): RichClip[] {
	if (!list.some((clip) => clipId(clip) === id)) return list;
	return list.map((clip) => (clipId(clip) === id ? { ...clip, pinned: !clip.pinned } : clip));
}

export function removeClip(list: RichClip[], id: string): RichClip[] {
	const kept = list.filter((clip) => clipId(clip) !== id);
	return kept.length === list.length ? list : kept;
}

/** Puts back what `before` had, under anything copied since. */
export function restoreClips(list: RichClip[], before: RichClip[]): RichClip[] {
	// Pinning is not copying: the same id and time is the same clip.
	const same = (a: RichClip) => (b: RichClip) => clipId(a) === clipId(b) && a.at === b.at;
	const since = list.filter((clip) => !before.some(same(clip)));
	const old = before
		.filter((clip) => !since.some((item) => clipId(item) === clipId(clip)))
		.map((clip) => list.find(same(clip)) ?? clip);
	return capped([...since, ...old]);
}

export function textsOf(list: RichClip[]): ClipEntry[] {
	return list.flatMap(({ text, at }) => (text === undefined ? [] : [{ text, at }]));
}

/** Pinned first. A search only finds texts. */
export function shownClips(list: RichClip[], query: string, filter: ClipFilter): RichClip[] {
	let shown =
		filter === "all"
			? list
			: list.filter((clip) => (filter === "images") === (clip.image !== undefined));
	if (query.trim()) {
		const found = new Set(searchEntries(textsOf(shown), query).map(({ text }) => text));
		shown = shown.filter(({ text }) => text !== undefined && found.has(text));
	}
	return [...shown.filter((clip) => clip.pinned), ...shown.filter((clip) => !clip.pinned)];
}

function readImage(value: unknown): Capture | null {
	const { path, width, height, thumbnail } = (value ?? {}) as Partial<Capture>;
	if (typeof path !== "string" || !path || typeof thumbnail !== "string") return null;
	if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
	return { path, width: width!, height: height!, thumbnail };
}

/** What `load_clipboard_rich_history` returns, without what is broken or repeated. */
export function readClips(saved: unknown): RichClip[] {
	if (!Array.isArray(saved)) return [];
	const out: RichClip[] = [];
	const seen = new Set<string>();
	for (const item of saved) {
		const { text, image, at, pinned } = (item ?? {}) as Record<string, unknown>;
		const time = typeof at === "number" && Number.isFinite(at) ? at : 0;
		const rest = { at: time, pinned: pinned === true };
		let clip: RichClip | null = null;
		if (typeof text === "string" && image == null) {
			if (pushEntry([], text).length) clip = { text, ...rest };
		} else if (text == null) {
			const read = readImage(image);
			if (read) clip = { image: read, ...rest };
		}
		if (!clip || seen.has(clipId(clip))) continue;
		seen.add(clipId(clip));
		out.push(clip);
	}
	return capped(out);
}
