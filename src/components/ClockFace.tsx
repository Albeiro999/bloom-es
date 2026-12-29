import { useEffect, useRef, useState } from "react";
import { getFormatLocale, t, useTranslation } from "../i18n";
import "./ClockFace.css";

export const CLOCK_FACES = ["classic", "bold", "thin", "flip", "analog", "pixel", "words"] as const;
export type ClockFaceId = (typeof CLOCK_FACES)[number];
export const CLOCK_FACE_KEY = "bloom-clock-face";

export function parseClockFace(raw: unknown): ClockFaceId {
	return CLOCK_FACES.find((face) => face === raw) ?? "classic";
}

/** The widest each face gets, in px, for whoever measures the pill. */
export const CLOCK_FACE_WIDTH: Record<ClockFaceId, number> = {
	classic: 64,
	bold: 64,
	thin: 64,
	flip: 64,
	analog: 22,
	pixel: 62,
	words: 92
};

export function msToNextMinute(now: number): number {
	return 60000 - (now % 60000);
}

/** The time to the nearest five minutes, with the hour it is and the one coming. */
export function phraseAt(hours: number, minutes: number) {
	const rounded = Math.round(minutes / 5) * 5;
	const hour = (hours + (rounded === 60 ? 1 : 0)) % 12 || 12;
	return { step: rounded % 60, hour, next: (hour % 12) + 1 };
}

function useMinute(live: boolean): Date {
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		if (!live) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		// Also on the way back from sleep or from hidden, when the timer is late.
		const tick = () => {
			clearTimeout(timer);
			setNow(new Date());
			timer = setTimeout(tick, msToNextMinute(Date.now()) + 20);
		};
		tick();
		document.addEventListener("visibilitychange", tick);
		window.addEventListener("focus", tick);
		return () => {
			clearTimeout(timer);
			document.removeEventListener("visibilitychange", tick);
			window.removeEventListener("focus", tick);
		};
	}, [live]);
	return now;
}

/** One flap. It turns when its digit changes, not when it first shows. */
function Flap({ digit }: { digit: string }) {
	const first = useRef(digit);
	const changed = useRef(false);
	if (digit !== first.current) changed.current = true;
	return (
		<span className="cf-flap">
			<span key={digit} className={changed.current ? "cf-card is-new" : "cf-card"}>
				{digit}
			</span>
		</span>
	);
}

/** 3×5 digits, one number per row, the left pixel in the high bit. */
const GLYPHS = [
	[7, 5, 5, 5, 7],
	[2, 6, 2, 2, 7],
	[7, 1, 7, 4, 7],
	[7, 1, 7, 1, 7],
	[5, 5, 7, 1, 1],
	[7, 4, 7, 1, 7],
	[7, 4, 7, 5, 7],
	[7, 1, 1, 1, 1],
	[7, 5, 7, 5, 7],
	[7, 5, 7, 1, 7]
];

function Pixels({ figures }: { figures: string }) {
	let path = "";
	let x = 0;
	const dot = (left: number, top: number) => {
		path += `M${left} ${top}h.82v.82h-.82z`;
	};
	for (const char of figures) {
		const glyph = GLYPHS[Number(char)];
		if (glyph) {
			glyph.forEach((row, y) => {
				for (let i = 0; i < 3; i++) if (row & (4 >> i)) dot(x + i, y);
			});
			x += 4;
		} else {
			dot(x, 1);
			dot(x, 3);
			x += 2;
		}
	}
	const width = Math.max(1, x - 1);
	return (
		<svg width={width * 2.4} height={12} viewBox={`0 0 ${width} 5`}>
			<path d={path} fill="currentColor" />
		</svg>
	);
}

function Analog({ hours, minutes }: { hours: number; minutes: number }) {
	return (
		<svg width={22} height={22} viewBox="0 0 22 22">
			<circle className="cf-rim" cx={11} cy={11} r={10.4} />
			{Array.from({ length: 12 }, (_, i) => (
				<line
					key={i}
					className="cf-mark"
					x1={11}
					y1={2}
					x2={11}
					y2={3.2}
					transform={`rotate(${i * 30} 11 11)`}
				/>
			))}
			<line
				className="cf-hand cf-hand--hour"
				x1={11}
				y1={11}
				x2={11}
				y2={6}
				transform={`rotate(${(hours % 12) * 30 + minutes / 2} 11 11)`}
			/>
			<line
				className="cf-hand"
				x1={11}
				y1={11}
				x2={11}
				y2={3.5}
				transform={`rotate(${minutes * 6} 11 11)`}
			/>
			<circle className="cf-pin" cx={11} cy={11} r={1.4} />
		</svg>
	);
}

export function ClockFace({
	face,
	hour24,
	now
}: {
	face: ClockFaceId;
	hour24: boolean;
	now?: Date;
}) {
	useTranslation();
	const ticking = useMinute(!now);
	const date = now ?? ticking;
	const time = date.toLocaleTimeString(getFormatLocale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: !hour24
	});
	// "11:46 a. m.": the figures lead, what follows them is smaller.
	const split = /^(\d[\d:.]*)\s+(\D+)$/.exec(time);
	const figures = split ? split[1] : time;
	const period = split && <small>{split[2]}</small>;

	let drawing;
	if (face === "analog") {
		drawing = <Analog hours={date.getHours()} minutes={date.getMinutes()} />;
	} else if (face === "words") {
		const { step, hour, next } = phraseAt(date.getHours(), date.getMinutes());
		drawing = (
			<span className="cf-phrase">
				{t(`surfaces4c.clock.phrase.${step}`, {
					hour: t(`surfaces4c.clock.hour.${hour}`),
					next: t(`surfaces4c.clock.hour.${next}`)
				})}
			</span>
		);
	} else if (face === "flip") {
		const chars = [...figures];
		drawing = (
			<>
				{chars.map((char, i) =>
					/\d/.test(char) ? (
						// Counted from the end: the minutes stay put when the hour gains a digit.
						<Flap key={chars.length - i} digit={char} />
					) : (
						<span key={chars.length - i} className="cf-gap" />
					)
				)}
				{period}
			</>
		);
	} else {
		drawing = (
			<>
				{face === "pixel" ? <Pixels figures={figures} /> : figures}
				{period}
			</>
		);
	}

	return (
		<span className={`cf cf--${face}`} title={face === "words" ? time : undefined}>
			<span className="sr-only">{time}</span>
			<span className="cf-draw" aria-hidden="true">
				{drawing}
			</span>
		</span>
	);
}
