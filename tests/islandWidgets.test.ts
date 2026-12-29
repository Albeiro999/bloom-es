import { describe, expect, test } from "bun:test";
import { openCamera } from "../src/components/MirrorNotch";
import { clampSetting, stepScroll } from "../src/components/Teleprompter";

function fakeStream() {
	const tracks = [{ stopped: false, stop: () => void (tracks[0].stopped = true) }];
	return { stream: { getTracks: () => tracks } as unknown as MediaStream, track: tracks[0] };
}

describe("openCamera", () => {
	test("turns the camera off when it is closed", async () => {
		const { stream, track } = fakeStream();
		const shown: MediaStream[] = [];
		const close = openCamera(
			async () => stream,
			(s) => shown.push(s),
			() => {}
		);
		await Promise.resolve();
		expect(shown).toEqual([stream]);
		expect(track.stopped).toBe(false);
		close();
		expect(track.stopped).toBe(true);
	});
	test("closed before the camera answers: turned off at once and never shown", async () => {
		const { stream, track } = fakeStream();
		let answer!: (stream: MediaStream) => void;
		const shown: MediaStream[] = [];
		const close = openCamera(
			() => new Promise((resolve) => (answer = resolve)),
			(s) => shown.push(s),
			() => {}
		);
		close();
		answer(stream);
		await Promise.resolve();
		await Promise.resolve();
		expect(track.stopped).toBe(true);
		expect(shown).toEqual([]);
	});
	test("an error after closing says nothing", async () => {
		const errors: unknown[] = [];
		const open = () => Promise.reject(new Error("no"));
		openCamera(
			open,
			() => {},
			(e) => errors.push(e)
		)();
		await new Promise((done) => setTimeout(done));
		expect(errors).toEqual([]);
	});
});

describe("teleprompter", () => {
	test("moves by the time that passed, without jumps and up to the end", () => {
		expect(stepScroll(10, 40, 50, 1000)).toBe(12);
		expect(stepScroll(10, 40, 60_000, 1000)).toBe(14);
		expect(stepScroll(999, 200, 100, 1000)).toBe(1000);
		expect(stepScroll(10, 40, -5, 1000)).toBe(10);
	});
	test("keeps the settings in range", () => {
		expect(clampSetting("speed", 9999)).toBe(200);
		expect(clampSetting("opacity", 0)).toBe(30);
		expect(clampSetting("size", "x")).toBe(22);
		expect(clampSetting("size", Number.NaN)).toBe(22);
	});
});
