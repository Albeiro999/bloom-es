import { AnimatePresence, m } from "framer-motion";
import { useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { useFlag } from "../hooks/useFlag";
import { useLyrics } from "../hooks/useLyrics";
import { flow } from "../i18n";
import { lyricIndex } from "../lyrics";
import { motionReduced } from "../motion";
import "./LyricLine.css";

export interface LyricLineProps {
	title: string;
	artist: string;
	durationMs: number | null;
	/** Current position of the song, extrapolated while it plays. */
	getPositionMs: () => number;
	isPlaying: boolean;
	/** Whether there are lyrics to show: the line takes 18 px of height only then. */
	onActiveChange?: (active: boolean) => void;
}

/** A line changes a little before it is sung, so it can be read on time. */
const LEAD_MS = 200;

/** A line longer than the player slides to its end while it is sung. */
function Verse({ text, sungMs, lastsMs, isPlaying }: VerseProps) {
	const ref = useRef<HTMLSpanElement>(null);
	const slide = useRef<Animation | null>(null);
	useLayoutEffect(() => {
		const words = ref.current!;
		const hidden = words.scrollWidth - words.parentElement!.clientWidth;
		if (hidden <= 0 || motionReduced()) return;
		const animation = words.animate(
			[{ transform: "none" }, { transform: `translateX(${(-hidden - 8) * flow()}px)` }],
			{ delay: lastsMs * 0.18, duration: lastsMs * 0.62, easing: "ease-in-out", fill: "both" }
		);
		animation.currentTime = sungMs;
		slide.current = animation;
		return () => animation.cancel();
	}, []); // eslint-disable-line react-hooks/exhaustive-deps -- each line is a new verse
	useLayoutEffect(() => {
		if (isPlaying) slide.current?.play();
		else slide.current?.pause();
	}, [isPlaying]);
	return <span ref={ref}>{text}</span>;
}

interface VerseProps {
	text: string;
	/** How much of the line was already sung when it appeared. */
	sungMs: number;
	lastsMs: number;
	isPlaying: boolean;
}

/** The line of the song being sung, in time with the music. Renders nothing without synced lyrics. */
export function LyricLine({
	title,
	artist,
	durationMs,
	getPositionMs,
	isPlaying,
	onActiveChange
}: LyricLineProps) {
	const lines = useLyrics(useFlag("bloom-lyrics-enabled"), title, artist, durationMs);
	const [, wake] = useReducer((n: number) => n + 1, 0);

	// Between two songs the line keeps its place until it is known if there is another.
	const active = useRef(false);
	if (lines) active.current = lines.length > 0;
	const isActive = active.current;
	const notify = useRef(onActiveChange);
	notify.current = onActiveChange;
	useEffect(() => {
		if (!isActive) return;
		notify.current?.(true);
		return () => notify.current?.(false);
	}, [isActive]);

	const position = getPositionMs() + LEAD_MS;
	const index = lines ? lyricIndex(lines, position) : -1;
	const next = lines?.[index + 1];
	// Sleeps until the next line. Without deps: a seek reaches here as a new render.
	useEffect(() => {
		if (!isPlaying || !next) return;
		const timer = setTimeout(wake, Math.max(30, next.at - getPositionMs() - LEAD_MS));
		return () => clearTimeout(timer);
	});

	if (!isActive) return null;
	const line = lines?.[index];
	const start = line?.at ?? 0;
	return (
		<div className="lyric">
			<AnimatePresence initial={false}>
				<m.div
					key={`${title}-${index}`}
					className={line?.text ? "lyric-line" : "lyric-line is-wordless"}
					initial={{ opacity: 0, y: 11 }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: -11 }}
					transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
				>
					<Verse
						text={line?.text || "♪"}
						sungMs={position - start}
						lastsMs={Math.min(7000, (next?.at ?? Infinity) - start)}
						isPlaying={isPlaying}
					/>
				</m.div>
			</AnimatePresence>
		</div>
	);
}
