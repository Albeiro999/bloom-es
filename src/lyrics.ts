// Synced lyrics (LRC): looking a song up in LRCLIB, reading its lines and
// knowing which one is playing.
export interface LyricLine {
	/** Position in the song, ms. */
	at: number;
	text: string;
}

/** "[01:02.50] words" lines, sorted by time. A line may carry several times;
 * tags such as [ar:…] are skipped and [offset:…] is applied. */
export function parseLrc(source: string): LyricLine[] {
	const offset = Number(/\[offset:\s*([+-]?\d+)\s*\]/i.exec(source)?.[1] ?? 0);
	const lines: LyricLine[] = [];
	for (const row of source.split(/\r?\n/)) {
		const times = [...row.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
		if (times.length === 0) continue;
		const text = row
			.replace(/\[[^\]]*\]/g, "")
			.replace(/<\d+:\d+(?:\.\d+)?>/g, "")
			.trim();
		for (const [, minutes, seconds, fraction] of times) {
			const ms = fraction ? Number(fraction.padEnd(3, "0")) : 0;
			// A positive offset shows the lyrics sooner.
			lines.push({
				at: Math.max(0, Number(minutes) * 60000 + Number(seconds) * 1000 + ms - offset),
				text
			});
		}
	}
	return lines.sort((a, b) => a.at - b.at);
}

/** Index of the line being sung, or -1 before the first one. */
export function lyricIndex(lines: readonly LyricLine[], positionMs: number): number {
	let low = 0;
	let high = lines.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (lines[middle].at <= positionMs) low = middle + 1;
		else high = middle;
	}
	return low - 1;
}

// "(Official Video)", "[Letra]", "(En vivo)"
const BRACKETED =
	/\s*[([][^)\]]*\b(?:official|oficial|video|videoclip|audio|lyrics?|letra|visuali[sz]er|remaster(?:ed|izado)?|explicit|hd|hq|4k|mv|m\/v|en vivo|en directo|live)\b[^)\]]*[)\]]/gi;
// The same at the end without brackets: "… Official Video", "… | anything"
const TAIL =
	/\s+(?:(?:official|oficial)\s+(?:music\s+|lyrics?\s+)?(?:video|audio)|(?:video|videoclip|audio)\s+oficial|lyrics?\s+video)$|\s+[|•·]\s.*$/i;
// "… - Remastered 2011", "… - 2011 Remaster", "… - Radio Edit"
const VERSION =
	/\s+[-–—]\s+(?:\d{4}\s+)?(?:remaster|live\b|en vivo\b|en directo\b|single version|radio edit|mono\b|stereo\b).*$/i;
const GUESTS = /\s*[([]?\b(?:feat(?:uring)?|ft)\b\.?\s.*$|\s*[([](?:with|con)\s[^)\]]*[)\]]/i;

/** Players and browsers decorate titles ("Song (Official Video)", "Artist -
 * Topic"); lyric databases do not. */
export function songQuery(title: string, artist: string): { title: string; artist: string } {
	const plain = title.trim().replace(VERSION, "");
	let song = plain.replace(BRACKETED, "").replace(TAIL, "").trim();
	let singer = artist
		.replace(/\s*-\s*topic$/i, "")
		.replace(/vevo$/i, "")
		.trim();
	// Browser videos: "Artist - Song", uploaded by some channel.
	const split = /^(.+?)\s+[-–—]\s+(.+)$/.exec(song);
	if (split) {
		const same = (a: string, b: string) =>
			a.toLowerCase().replace(/\W/g, "") === b.toLowerCase().replace(/\W/g, "");
		const isVideo = song !== plain || artist !== singer || !singer;
		if (isVideo || same(split[1], singer)) {
			singer = split[1];
			song = split[2];
		}
	}
	return {
		title: song.replace(GUESTS, "").trim() || title,
		artist: singer.replace(GUESTS, "").trim()
	};
}

interface LrclibRecord {
	/** Seconds. */
	duration: number;
	instrumental: boolean;
	syncedLyrics: string | null;
}

/** LRCLIB asked for a pause. */
export class LyricsBusy extends Error {
	constructor(readonly retryMs: number) {
		super("LRCLIB is busy");
	}
}

async function askLrclib<T>(path: string, query: Record<string, string>, signal: AbortSignal) {
	const response = await fetch(`https://lrclib.net/api/${path}?${new URLSearchParams(query)}`, {
		headers: { "Lrclib-Client": "Bloom" },
		signal
	});
	if (response.status === 404) return null;
	if (response.status === 429) {
		throw new LyricsBusy((Number(response.headers.get("Retry-After")) || 30) * 1000);
	}
	if (!response.ok) throw new Error(`LRCLIB returned ${response.status}`);
	return (await response.json()) as T;
}

/** The synced lines of a song, or none. A recording of another length would be out of step. */
export async function findLyrics(
	title: string,
	artist: string,
	seconds: number,
	signal: AbortSignal
): Promise<LyricLine[]> {
	const song = songQuery(title, artist);
	if (!song.artist) return [];
	const exact = await askLrclib<LrclibRecord>(
		"get",
		{ track_name: song.title, artist_name: song.artist, duration: String(seconds) },
		signal
	);
	if (exact?.syncedLyrics) return parseLrc(exact.syncedLyrics);
	if (exact?.instrumental) return [];

	const records = await askLrclib<LrclibRecord[]>(
		"search",
		{ track_name: song.title, artist_name: song.artist.split(/\s*[,;&]\s/)[0] },
		signal
	);
	const away = ({ duration }: LrclibRecord) => Math.abs(duration - seconds);
	const [best] = (records ?? [])
		.filter((record) => record.syncedLyrics && away(record) <= 3)
		.sort((a, b) => away(a) - away(b));
	return best?.syncedLyrics ? parseLrc(best.syncedLyrics) : [];
}
