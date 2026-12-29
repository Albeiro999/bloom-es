import { describe, expect, test } from "bun:test";
import {
	CLOCK_FACES,
	CLOCK_FACE_WIDTH,
	msToNextMinute,
	parseClockFace,
	phraseAt
} from "../src/components/ClockFace";
import { createMemo, formatElapsed, pickFormat } from "../src/components/VoiceRecorder";
import type { VoiceState } from "../src/components/VoiceRecorder";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";

describe("ClockFace", () => {
	test("anything unknown is the classic face", () => {
		expect(parseClockFace("flip")).toBe("flip");
		expect(parseClockFace("nope")).toBe("classic");
		expect(parseClockFace(null)).toBe("classic");
	});
	test("waits until the next minute", () => {
		expect(msToNextMinute(120_000)).toBe(60_000);
		expect(msToNextMinute(150_000)).toBe(30_000);
		expect(msToNextMinute(179_999)).toBe(1);
	});
	test("rounds to five minutes", () => {
		expect(phraseAt(0, 0)).toEqual({ step: 0, hour: 12, next: 1 });
		expect(phraseAt(10, 30)).toEqual({ step: 30, hour: 10, next: 11 });
		expect(phraseAt(10, 43)).toEqual({ step: 45, hour: 10, next: 11 });
		expect(phraseAt(12, 58)).toEqual({ step: 0, hour: 1, next: 2 });
		expect(phraseAt(23, 58)).toEqual({ step: 0, hour: 12, next: 1 });
	});
	test("has every hour and step in both languages", () => {
		for (const { surfaces4c } of [en, es]) {
			const hours: Record<string, string> = surfaces4c.clock.hour;
			const phrases: Record<string, string> = surfaces4c.clock.phrase;
			for (let i = 1; i <= 12; i++) expect(hours[i]).toBeTruthy();
			for (let step = 0; step < 60; step += 5) expect(phrases[step]).toBeTruthy();
		}
		const { step, hour } = phraseAt(10, 30);
		const { clock } = es.surfaces4c;
		const phrase = (clock.phrase as Record<string, string>)[step];
		expect(phrase.replace("{{hour}}", (clock.hour as Record<string, string>)[hour])).toBe(
			"diez y media"
		);
	});
	test("every face fits the pill", () => {
		for (const face of CLOCK_FACES) {
			expect(CLOCK_FACE_WIDTH[face]).toBeGreaterThan(0);
			expect(CLOCK_FACE_WIDTH[face]).toBeLessThanOrEqual(face === "words" ? 92 : 64);
		}
	});
});

test("pickFormat takes the first one supported", () => {
	expect(pickFormat(() => true).ext).toBe("m4a");
	expect(pickFormat((mime) => !mime.startsWith("audio/mp4")).ext).toBe("webm");
	expect(pickFormat((mime) => mime.startsWith("audio/ogg")).ext).toBe("ogg");
	expect(pickFormat(() => false)).toEqual({ mime: "", ext: "webm" });
});

test("formatElapsed", () => {
	expect(formatElapsed(0)).toBe("0:00");
	expect(formatElapsed(65_900)).toBe("1:05");
	expect(formatElapsed(3_661_000)).toBe("1:01:01");
});

const settle = () => new Promise((done) => setTimeout(done));

function memoWith(save: (blob: Blob) => Promise<string> = async () => "memo.webm") {
	const track = { stopped: false, stop: () => void (track.stopped = true) };
	const stream = { getTracks: () => [track] } as unknown as MediaStream;
	const blob = new Blob(["voice"]);
	const states: VoiceState[] = [];
	const saved: string[] = [];
	const clock = { now: 0 };
	let answer!: () => void;
	const memo = createMemo({
		open: () => new Promise<MediaStream>((resolve) => (answer = () => resolve(stream))),
		record: () => ({ stop: async () => blob, close: () => {} }),
		save,
		onState: (state) => states.push(state),
		onSaved: (path) => saved.push(path),
		now: () => clock.now
	});
	const start = async () => {
		memo.start();
		answer();
		await settle();
	};
	return { memo, track, blob, states, saved, clock, start, answer: () => answer() };
}

describe("voice memo", () => {
	test("stopping turns the microphone off and saves", async () => {
		const { memo, track, saved, states, start } = memoWith();
		await start();
		expect(track.stopped).toBe(false);
		memo.stop();
		expect(track.stopped).toBe(true);
		await settle();
		expect(saved).toEqual(["memo.webm"]);
		expect(states.at(-1)).toBe("saved");
	});
	test("discarding turns it off and saves nothing", async () => {
		const { memo, track, saved, start } = memoWith();
		await start();
		memo.discard();
		await settle();
		expect(track.stopped).toBe(true);
		expect(saved).toEqual([]);
	});
	test("gone while the microphone is still starting", async () => {
		const { memo, track, states, answer } = memoWith();
		memo.start();
		memo.suspend();
		answer();
		await settle();
		expect(track.stopped).toBe(true);
		expect(states).toEqual(["starting", "idle"]);
	});
	test("interrupted: saved only from one second on", async () => {
		const short = memoWith();
		await short.start();
		short.clock.now = 900;
		short.memo.suspend();
		await settle();
		expect(short.track.stopped).toBe(true);
		expect(short.saved).toEqual([]);

		const long = memoWith();
		await long.start();
		long.clock.now = 1000;
		long.memo.suspend();
		expect(long.track.stopped).toBe(true);
		await settle();
		expect(long.saved).toEqual(["memo.webm"]);
	});
	test("a failed save keeps the recording, and retrying saves the same bytes", async () => {
		const tried: Blob[] = [];
		const { memo, track, blob, saved, states, start } = memoWith(async (data) => {
			tried.push(data);
			if (tried.length === 1) throw new Error("disk");
			return "memo.webm";
		});
		const error = console.error;
		console.error = () => {};
		await start();
		memo.stop();
		await settle();
		console.error = error;
		expect(track.stopped).toBe(true);
		expect(states.at(-1)).toBe("failed");
		memo.retry();
		await settle();
		expect(tried).toEqual([blob, blob]);
		expect(saved).toEqual(["memo.webm"]);
	});
});
