import { afterEach, beforeEach, expect, test } from "bun:test";
import { GRACE, REST, startPace } from "../web/world/pace";
import { topAt, type Place } from "../web/world/place";

// A browser of 60 frames a second whose time goes by when told.
let time = 0;
let jobs: { id: number; at: number; run: (time: number) => void }[] = [];
let ids = 0;
let events: EventTarget;
const page = Object.assign(new EventTarget(), { hidden: false });
const real: Record<string, unknown> = {};
const later = (at: number, run: (time: number) => void) => {
	jobs.push({ id: ++ids, at, run });
	return ids;
};
const drop = (id: number) => {
	jobs = jobs.filter((job) => job.id !== id);
};
const pass = (ms: number) => {
	const end = time + ms;
	for (;;) {
		const next = jobs.filter(({ at }) => at <= end).sort((a, b) => a.at - b.at)[0];
		if (!next) break;
		drop(next.id);
		time = next.at;
		next.run(time);
	}
	time = end;
};

const browser = {
	document: page,
	scrollY: 0,
	performance: { now: () => time },
	requestAnimationFrame: (run: (time: number) => void) =>
		later((Math.floor((time * 60) / 1000 + 1e-6) + 1) * (1000 / 60), run),
	cancelAnimationFrame: drop,
	setTimeout: (run: () => void, ms: number) => later(time + ms, run),
	clearTimeout: drop,
	addEventListener: (kind: string, run: () => void) => events.addEventListener(kind, run)
};
const world = globalThis as unknown as Record<string, unknown>;

beforeEach(() => {
	events = new EventTarget();
	[time, jobs, page.hidden] = [0, [], false];
	for (const [key, value] of Object.entries(browser)) {
		real[key] = world[key];
		world[key] = value;
	}
});
afterEach(() => {
	for (const key of Object.keys(browser)) world[key] = real[key];
});

function start(busy = () => false) {
	const drawn: boolean[] = [];
	startPace(
		(waited) => void drawn.push(waited),
		busy,
		() => 12
	);
	return (ms: number) => {
		drawn.length = 0;
		pass(ms);
		return [...drawn];
	};
}

test("hidden, the world is not drawn at all, and comes back at once", () => {
	const during = start(() => true);
	expect(during(1000).length).toBeGreaterThan(55);
	page.hidden = true;
	page.dispatchEvent(new Event("visibilitychange"));
	expect(during(60_000)).toEqual([]);
	expect(jobs).toEqual([]);
	// Not even if something happens meanwhile.
	events.dispatchEvent(new Event("scroll"));
	expect(during(1000)).toEqual([]);
	page.hidden = false;
	page.dispatchEvent(new Event("visibilitychange"));
	const back = during(100);
	expect(back.length).toBeGreaterThan(4);
	// The time away is not a slow frame.
	expect(back[0]).toBe(true);
	expect(back[1]).toBe(false);
});

test("at rest it is drawn 15 times a second at most, and at full pace when touched", () => {
	const during = start();
	during(GRACE + REST * 2);
	const rest = during(1000);
	expect(rest.length).toBeGreaterThan(8);
	expect(rest.length).toBeLessThanOrEqual(15);
	expect(rest.every(Boolean)).toBe(true);
	events.dispatchEvent(new Event("pointermove"));
	expect(during(GRACE / 2).length).toBeGreaterThan(27);
	during(GRACE);
	world.scrollY = 300;
	events.dispatchEvent(new Event("scroll"));
	expect(during(20).length).toBeGreaterThanOrEqual(1);
	expect(during(GRACE / 2).length).toBeGreaterThan(27);
});

test("with music it keeps its pace", () => {
	const during = start(() => true);
	during(5000);
	expect(during(1000).length).toBeGreaterThan(55);
});

test("a sheet goes with the page, sticks, and leaves with its section", () => {
	const sheet: Place = { left: 0, width: 400, height: 300, from: 1000, to: 1900, stick: 100 };
	expect(topAt(sheet, 0)).toBe(1000);
	expect(topAt(sheet, 900)).toBe(100);
	expect(topAt(sheet, 1500)).toBe(100);
	expect(topAt(sheet, 2000)).toBe(-100);
	expect(topAt({ ...sheet, stick: undefined }, 1500)).toBe(-500);
});
