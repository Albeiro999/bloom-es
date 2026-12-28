import { ArrowRightLeft, Bell, Check, CornerDownLeft, Timer } from "lucide-react";
import type { Row } from "./results";
import { parseTimer } from "./time";

const HOUR = 3600;

/** What the answer is about, drawn with its own value: the minutes of a timer on
 * a dial, the day of a reminder on a calendar page. */
function AnswerArt({ row, locale }: { row: Row; locale: string }) {
	const { action } = row;
	if (action.kind === "timer") {
		return (
			<svg className="launcher-dial" viewBox="0 0 42 42">
				<circle cx="21" cy="21" r="17" />
				<circle
					cx="21"
					cy="21"
					r="17"
					pathLength={1}
					strokeDasharray={`${Math.min(1, action.seconds / HOUR)} 1`}
				/>
			</svg>
		);
	}
	if (action.kind === "reminder") {
		const date = new Date(action.at);
		return (
			<span className="launcher-day">
				<small>{date.toLocaleDateString(locale, { weekday: "short" })}</small>
				{date.getDate()}
			</span>
		);
	}
	if (action.kind === "fill") {
		const Icon = parseTimer(action.text) ? Timer : Bell;
		return <Icon size={19} strokeWidth={2} />;
	}
	// A conversion carries its unit: "6,2 mi".
	return row.title.includes(" ") ? <ArrowRightLeft size={18} strokeWidth={2.2} /> : "=";
}

/** The inside of the direct answer: the result in large, and what Enter does with it. */
export function AnswerCard({ row, locale, done }: { row: Row; locale: string; done?: string }) {
	return (
		<>
			<span className="launcher-art" aria-hidden="true">
				<AnswerArt row={row} locale={locale} />
			</span>
			<span className="launcher-text">
				<span className="launcher-sub">{row.subtitle}</span>
				<span className={`launcher-answer${row.title.length > 18 ? " is-long" : ""}`}>
					{row.title}
				</span>
			</span>
			<span className="launcher-do">
				{done ?? row.verb}
				{done ? (
					<Check size={14} strokeWidth={2.8} />
				) : (
					<CornerDownLeft size={13} strokeWidth={2.4} />
				)}
			</span>
		</>
	);
}
