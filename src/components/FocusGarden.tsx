import { useId } from "react";
import { PETALS } from "../bloomIcons/petals";
import {
	dayKey,
	flowerLook,
	flowerStage,
	readGarden,
	weekOf,
	type GardenLog
} from "../focusGarden";
import { getFormatLocale, t, tCount, useTranslation } from "../i18n";
import "./FocusGarden.css";

/** Flowers drawn per day before "+n". */
const SHOWN = 4;

export function GrowingFlower({
	progress,
	seed,
	size = 96
}: {
	progress: number;
	seed: number | string;
	size?: number;
}) {
	const id = useId();
	const { stem, leaf, open } = flowerStage(progress);
	const { shape, colors } = flowerLook(seed);
	const { path, count } = PETALS[shape];
	// Full bloom is kept for the finished flower.
	const scale = open === 1 ? 0.7 : 0.18 + 0.28 * open;
	const width = scale * (0.65 + 0.35 * open);
	const turn = -45 * (1 - open);
	return (
		<svg
			className="fg-flower"
			width={size}
			height={size * 1.3}
			viewBox="0 0 100 130"
			aria-hidden="true"
		>
			<linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" stopColor={colors[0]} />
				<stop offset="1" stopColor={colors[1]} />
			</linearGradient>
			<path className="fg-soil" d="M28 125H72" />
			<path
				className="fg-stem"
				d="M50 125V40"
				style={{ transformOrigin: "50px 125px", transform: `scaleY(${stem})` }}
			/>
			<path
				className="fg-leaf"
				d="M0 0C6-14 22-16 28-10C22 2 8 6 0 0Z"
				style={{ transform: `translate(50px, 103px) scale(${leaf})` }}
			/>
			<g style={{ transform: `translate(50px, ${125 - 85 * stem}px)` }}>
				<g
					className="fg-petals"
					style={{ transform: `scale(${width}, ${scale}) rotate(${turn}deg)` }}
				>
					<path d={path} fill={`url(#${id})`} transform="translate(-50 -50)" />
				</g>
				<g
					className="fg-petals"
					style={{
						transform: `scale(${width * 0.6}, ${scale * 0.6}) rotate(${turn * 2 + 180 / count}deg)`
					}}
				>
					<path d={path} fill={colors[0]} transform="translate(-50 -50)" />
				</g>
				<circle className="fg-heart" r={1 + 6 * open} />
			</g>
		</svg>
	);
}

function MiniFlower({ seed }: { seed: string }) {
	const { shape, colors } = flowerLook(seed);
	return (
		<svg width="12" height="12" viewBox="0 0 100 100">
			<path d={PETALS[shape].path} fill={colors[1]} />
			<circle className="fg-heart" cx="50" cy="50" r="13" />
		</svg>
	);
}

export function FocusGarden({
	progress,
	active,
	mondayFirst = false,
	log = readGarden()
}: {
	/** 0..1 of the work block. */
	progress: number;
	/** A work block is running or paused. */
	active: boolean;
	mondayFirst?: boolean;
	log?: GardenLog;
}) {
	useTranslation();
	const now = new Date();
	const week = weekOf(log, now, mondayFirst);
	const total = week.reduce((sum, day) => sum + day.count, 0);
	const summary = total
		? t("islandWidgets.garden.thisWeek", {
				flowers: tCount("islandWidgets.garden.flowers", total)
			})
		: t("islandWidgets.garden.empty");
	const locale = getFormatLocale();
	const narrow = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
	const long = new Intl.DateTimeFormat(locale, { weekday: "long" });
	// A block cut short leaves a bud.
	const shown = active || progress >= 1 ? progress : Math.min(progress, 0.35);
	// The finished flower is already counted, and keeps its look.
	const today = log[dayKey(now)] ?? 0;
	const seed = `${dayKey(now)}:${progress >= 1 ? Math.max(today - 1, 0) : today}`;
	return (
		<div className="fg">
			<GrowingFlower progress={shown} seed={seed} />
			<ul className="fg-week" aria-label={summary}>
				{week.map(({ key, date, count, isToday, isFuture }) => (
					<li
						key={key}
						className={`${isToday ? "is-today" : ""}${isFuture ? " is-future" : ""}`}
						aria-current={isToday ? "date" : undefined}
						aria-label={`${long.format(date)}: ${tCount("islandWidgets.garden.flowers", count)}`}
					>
						<div className="fg-stack" aria-hidden="true">
							{count > SHOWN && <small>+{count - SHOWN}</small>}
							{count ? (
								Array.from({ length: Math.min(count, SHOWN) }, (_, i) => (
									<MiniFlower key={i} seed={`${key}:${i}`} />
								))
							) : (
								<span className="fg-dot" />
							)}
						</div>
						<span aria-hidden="true">{narrow.format(date)}</span>
					</li>
				))}
			</ul>
			<p className="fg-summary">{summary}</p>
		</div>
	);
}
