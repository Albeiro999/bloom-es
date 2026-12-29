import { afterEach, beforeEach, describe, expect, jest, mock, setSystemTime, test } from "bun:test";
import {
	SKIP_BACK_MS,
	SKIP_FORWARD_MS,
	createSleepTimer,
	isLong,
	oledPixelShift,
	positionNow,
	shiftAt,
	skipTarget,
	type MediaNow
} from "../src/mediaPro";

const START = 1_800_000_000_000;
const song = (over: Partial<MediaNow> = {}): MediaNow => ({
	title: "One",
	artist: "Someone",
	has_media: true,
	is_playing: true,
	position_ms: 60_000,
	duration_ms: 200_000,
	position_updated_at: START,
	...over
});

beforeEach(() => {
	jest.useFakeTimers();
	setSystemTime(START);
});
afterEach(() => {
	jest.useRealTimers();
	setSystemTime();
});
/** The clock and the timers, together. */
const pass = (ms: number) => {
	setSystemTime(Date.now() + ms);
	jest.advanceTimersByTime(ms);
};

describe("where it is", () => {
	test("goes on while it plays, up to its end", () => {
		expect(positionNow(song(), START + 5000)).toBe(65_000);
		expect(positionNow(song({ is_playing: false }), START + 5000)).toBe(60_000);
		expect(positionNow(song(), START + 900_000)).toBe(200_000);
		expect(positionNow(song({ duration_ms: 0 }), START + 900_000)).toBe(960_000);
	});
	test("jumps stay inside of it", () => {
		expect(skipTarget(song(), SKIP_FORWARD_MS, START + 1000)).toBe(91_000);
		expect(skipTarget(song({ position_ms: 4000 }), SKIP_BACK_MS, START)).toBe(0);
		expect(skipTarget(song({ position_ms: 190_000 }), SKIP_FORWARD_MS, START)).toBe(200_000);
	});
	test("it is long over ten minutes", () => {
		expect(isLong({ duration_ms: 600_000 })).toBe(false);
		expect(isLong({ duration_ms: 600_001 })).toBe(true);
		expect(isLong({})).toBe(false);
	});
});

describe("the sleep timer", () => {
	function timerOf() {
		let seen: ((media: MediaNow) => void) | undefined;
		const pause = mock();
		const timer = createSleepTimer((run) => {
			seen = run;
			return () => void (seen = undefined);
		}, pause);
		return { timer, pause, tell: (media: MediaNow) => seen?.(media), watching: () => !!seen };
	}

	test("pauses after its minutes, and says when it changes", () => {
		const { timer, pause, watching } = timerOf();
		const changed = mock();
		const stop = timer.subscribe(changed);
		timer.set(15, song());
		expect(timer.get()).toEqual({ choice: 15, endsAt: START + 900_000 });
		pass(899_000);
		expect(pause).not.toHaveBeenCalled();
		pass(1000);
		expect(pause).toHaveBeenCalledTimes(1);
		expect(timer.get()).toBeNull();
		expect(watching()).toBe(false);
		expect(changed).toHaveBeenCalledTimes(2);
		stop();
	});

	test("does not start what is already paused", () => {
		const { timer, pause, tell } = timerOf();
		timer.set(15, song());
		tell(song({ is_playing: false }));
		pass(900_000);
		expect(pause).not.toHaveBeenCalled();
		expect(timer.get()).toBeNull();
	});

	test("called off or chosen again, the one before does nothing", () => {
		const { timer, pause } = timerOf();
		timer.set(15, song());
		timer.set(30, song());
		pass(900_000);
		expect(pause).not.toHaveBeenCalled();
		timer.cancel();
		pass(3_600_000);
		expect(pause).not.toHaveBeenCalled();
	});

	test("at the end of the song, just before the next one", () => {
		const { timer, pause } = timerOf();
		timer.set("track", song());
		expect(timer.get()).toEqual({ choice: "track", endsAt: null });
		pass(139_000);
		expect(pause).not.toHaveBeenCalled();
		pass(1000);
		expect(pause).toHaveBeenCalledTimes(1);
	});

	test("follows the song when it is moved or stopped", () => {
		const { timer, pause, tell } = timerOf();
		timer.set("track", song());
		tell(song({ is_playing: false }));
		pass(600_000);
		expect(pause).not.toHaveBeenCalled();
		tell(song({ position_ms: 190_000, position_updated_at: Date.now() }));
		pass(10_000);
		expect(pause).toHaveBeenCalledTimes(1);
	});

	test("goes on with a song chosen by hand, and stops at one that came by itself", () => {
		const { timer, pause, tell } = timerOf();
		timer.set("track", song());
		pass(10_000);
		tell(song({ title: "Two", position_ms: 0, position_updated_at: Date.now() }));
		expect(pause).not.toHaveBeenCalled();
		pass(196_000);
		tell(song({ title: "Three", position_ms: 0, position_updated_at: Date.now() }));
		expect(pause).toHaveBeenCalledTimes(1);
	});

	test("without a known length it waits for the change, and ends with the player", () => {
		const { timer, pause, tell } = timerOf();
		timer.set("track", song({ duration_ms: 0 }));
		pass(3_600_000);
		expect(pause).not.toHaveBeenCalled();
		tell(song({ title: "Two", duration_ms: 0 }));
		expect(pause).toHaveBeenCalledTimes(1);
		timer.set("track", song());
		tell(song({ title: "", artist: "", has_media: false, is_playing: false }));
		expect(timer.get()).toBeNull();
		expect(pause).toHaveBeenCalledTimes(1);
	});
});

describe("the care of OLED screens", () => {
	test("moves 1 or 2 px at most, and never away from its edge", () => {
		for (let step = 0; step < 8; step++) {
			const [x, y] = shiftAt(step);
			const near = shiftAt(step + 1);
			expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(2);
			expect(Math.max(Math.abs(x - near[0]), Math.abs(y - near[1]))).toBeLessThanOrEqual(1);
			expect(shiftAt(step, "top")[1]).toBeLessThanOrEqual(0);
			expect(shiftAt(step, "bottom")[1]).toBeGreaterThanOrEqual(0);
		}
		expect(shiftAt(0)).toEqual([0, 0]);
	});
	test("waits while the pointer is over it, and leaves it in its place", () => {
		let hovered = false;
		const element = { style: { translate: "" }, matches: () => hovered };
		const stop = oledPixelShift(element as never, { everyMs: 1000 });
		expect(element.style.translate).toBe("");
		pass(1000);
		expect(element.style.translate).toBe("1px 1px");
		hovered = true;
		pass(5000);
		expect(element.style.translate).toBe("1px 1px");
		hovered = false;
		pass(1000);
		expect(element.style.translate).toBe("2px 0px");
		stop();
		expect(element.style.translate).toBe("");
		pass(5000);
		expect(element.style.translate).toBe("");
	});
});
