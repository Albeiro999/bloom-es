import { useEffect, useState } from "react";
import { findLyrics, LyricsBusy, type LyricLine } from "../lyrics";

const KEPT_SONGS = 20;
/** Players send the title, the artist and the length one after another. */
const SETTLE_MS = 400;

const kept = new Map<string, LyricLine[]>();
let quietUntil = 0;

function keep(song: string, lines: LyricLine[]) {
	kept.delete(song);
	kept.set(song, lines);
	if (kept.size > KEPT_SONGS) kept.delete(kept.keys().next().value!);
}

/** The synced lines of the song that is playing: none if there are not any, null while it looks. */
export function useLyrics(
	enabled: boolean,
	title: string,
	artist: string,
	durationMs: number | null
): LyricLine[] | null {
	const seconds = Math.round((durationMs ?? 0) / 1000);
	const song = enabled && title && seconds > 0 ? `${title}\n${artist}\n${seconds}` : null;
	const [failed, setFailed] = useState<string | null>(null);
	const [, showFound] = useState<string | null>(null);

	useEffect(() => {
		if (!song || kept.has(song)) return;
		const abort = new AbortController();
		const look = async () => {
			try {
				keep(song, await findLyrics(title, artist, seconds, abort.signal));
				showFound(song);
			} catch (error) {
				if (abort.signal.aborted) return;
				if (error instanceof LyricsBusy) {
					quietUntil = Date.now() + error.retryMs;
					timer = setTimeout(look, error.retryMs);
				} else {
					// Not kept: the next time the player opens it is tried again.
					console.warn("Lyrics lookup failed:", error);
					setFailed(song);
				}
			}
		};
		let timer = setTimeout(look, Math.max(SETTLE_MS, quietUntil - Date.now()));
		return () => {
			abort.abort();
			clearTimeout(timer);
		};
	}, [song]); // eslint-disable-line react-hooks/exhaustive-deps -- the song is its title, artist and length

	if (!song || failed === song) return NONE;
	return kept.get(song) ?? null;
}

const NONE: LyricLine[] = [];
