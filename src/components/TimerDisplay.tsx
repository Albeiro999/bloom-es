import { AnimatePresence, m } from "framer-motion";
import { memo, useEffect, useReducer, useSyncExternalStore, type ReactNode } from "react";
import { getFormatLocale, t, useTranslation } from "../i18n";

/** Seconds outside the Island's state: only what shows them draws again each second. */
function createClock() {
	let seconds = 0;
	const watching = new Set<() => void>();
	return {
		get: () => seconds,
		set(next: number) {
			if (next === seconds) return;
			seconds = next;
			for (const tell of watching) tell();
		},
		watch(tell: () => void) {
			watching.add(tell);
			return () => void watching.delete(tell);
		}
	};
}
/** What is left of the timer. */
export const timerClock = createClock();
/** What has been recorded of a voice note. */
export const voiceClock = createClock();

const useSeconds = () => useSyncExternalStore(timerClock.watch, timerClock.get);
/** Whether there is time on it. */
export const useTimerSet = () => useSyncExternalStore(timerClock.watch, () => timerClock.get() > 0);

export function formatTimer(total: number): string {
	const left = Math.abs(total);
	return `${Math.floor(left / 60)}:${(left % 60).toString().padStart(2, "0")}`;
}

/** How much of the timer is done, 0 to 1. */
export const timerShare = (left: number, total: number): number =>
	total > 0 ? Math.min(1, Math.max(0, 1 - left / total)) : 0;

/** The time left, in the pill. */
export const TimerDisplay = memo(function TimerDisplay() {
	return <>{formatTimer(useSeconds())}</>;
});

/** How long the voice note goes, in the pill. */
export const VoiceTime = memo(function VoiceTime() {
	return <>{formatTimer(useSyncExternalStore(voiceClock.watch, voiceClock.get))}</>;
});

/** Draws the component again each second, while `on`. */
export function useEachSecond(on: boolean) {
	const [, tick] = useReducer((count: number) => count + 1, 0);
	useEffect(() => {
		if (!on) return;
		const timer = setInterval(tick, 1000);
		return () => clearInterval(timer);
	}, [on]);
}

/** The time since a moment, in Unix ms. */
export const ElapsedTime = memo(function ElapsedTime({ since }: { since: number }) {
	useEachSecond(true);
	return <>{formatTimer(Math.max(0, Math.floor((Date.now() - since) / 1000)))}</>;
});

/** Hands what it holds the share of the timer that is done, each second. */
export function TimerShare({
	total,
	children
}: {
	total: number;
	children: (share: number) => ReactNode;
}) {
	return <>{children(timerShare(useSeconds(), total))}</>;
}

/** "Ends at 11:46", or `idle` with no time on it. */
export const TimerEnd = memo(function TimerEnd({
	paused,
	hour24,
	idle
}: {
	paused: boolean;
	hour24: boolean;
	idle: string;
}) {
	useTranslation();
	const left = useSeconds();
	if (left === 0) return <>{idle}</>;
	const time = new Date(Date.now() + left * 1000).toLocaleTimeString(getFormatLocale(), {
		hour: "2-digit",
		minute: "2-digit",
		hour12: !hour24
	});
	return <>{t(paused ? "notch.calendar.pausedEndsAt" : "notch.calendar.endsAt", { time })}</>;
});

// Odometer-style digit for the timer clock. When the value changes the old
// digit rolls up and out while the new one rolls in from below with a slight
// 3D tilt — no card chrome, just the numerals.
const RollDigit = memo(function RollDigit({
	value,
	compact = false
}: {
	value: string;
	compact?: boolean;
}) {
	return (
		<span className={`roll-digit ${compact ? "compact" : ""}`}>
			<AnimatePresence initial={false}>
				<m.span
					key={value}
					className="roll-num"
					initial={{ y: "72%", rotateX: -50, opacity: 0 }}
					animate={{ y: "0%", rotateX: 0, opacity: 1 }}
					exit={{ y: "-72%", rotateX: 50, opacity: 0 }}
					transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
				>
					{value}
				</m.span>
			</AnimatePresence>
		</span>
	);
});

/** The big clock of the calendar panel. It shows `typed` while the time is edited, and
 * `idle` seconds with no time on it. */
export const TimerDigits = memo(function TimerDigits({
	typed,
	idle
}: {
	typed: string | null;
	idle: number;
}) {
	const left = useSeconds();
	const [minutes, secs] = (typed ?? formatTimer(left || idle)).split(":");
	const padded = minutes.padStart(2, "0");
	const compact = padded.length > 2;
	// Keys are counted from the right, so the digits keep their identity when the
	// minutes grow from two to three.
	const roll = (digits: string, of: string) =>
		[...digits].map((digit, i) => (
			<RollDigit key={`${of}${digits.length - i}`} value={digit} compact={compact} />
		));
	return (
		<>
			{roll(padded, "m")}
			<span className="timer-colon">:</span>
			{roll(secs, "s")}
		</>
	);
});
