import { afterEach, describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FocusGarden } from "../src/components/FocusGarden";
import {
	GARDEN_KEY,
	addFlower,
	dayKey,
	flowerLook,
	flowerStage,
	parseGarden,
	readGarden,
	recordFlower,
	weekOf
} from "../src/focusGarden";

describe("flowerStage", () => {
	test("stays in bounds, grows only, opens at the end", () => {
		expect(flowerStage(NaN)).toEqual({ stem: 0, leaf: 0, open: 0 });
		expect(flowerStage(-3)).toEqual(flowerStage(0));
		expect(flowerStage(7)).toEqual({ stem: 1, leaf: 1, open: 1 });
		let last = flowerStage(0);
		for (let i = 1; i <= 1000; i++) {
			const next = flowerStage(i / 1000);
			for (const part of ["stem", "leaf", "open"] as const) {
				expect(next[part]).toBeGreaterThanOrEqual(last[part]);
				expect(next[part]).toBeLessThanOrEqual(1);
			}
			if (i < 1000) expect(next.open).toBeLessThan(1);
			last = next;
		}
		expect(flowerStage(1 - 1e-12).open).toBeLessThan(1);
		expect(flowerStage(0.35)).toMatchObject({ stem: 1, open: 0 });
	});
});

describe("garden log", () => {
	test("drops garbage", () => {
		for (const bad of [null, "{", "[1]", "5", "null"]) expect(parseGarden(bad)).toEqual({});
		const raw = { "2026-01-02": 2, x: 1, "2026-01-03": 0, "2026-01-04": 1.5, "2026-01-05": "1" };
		expect(parseGarden(JSON.stringify(raw))).toEqual({ "2026-01-02": 2 });
	});

	test("adds one and keeps eight weeks", () => {
		const today = new Date(2026, 2, 1);
		const oldest = dayKey(new Date(2026, 2, 1 - 55));
		const tooOld = dayKey(new Date(2026, 2, 1 - 56));
		const log = addFlower({ [oldest]: 1, [tooOld]: 4 }, today);
		expect(log).toEqual({ [oldest]: 1, "2026-03-01": 1 });
		expect(addFlower(log, today)["2026-03-01"]).toBe(2);
	});

	test("week from Monday or Sunday, across month and year", () => {
		const day = new Date(2027, 0, 1);
		const monday = weekOf({ "2026-12-30": 3 }, day, true);
		expect(monday.map((d) => d.key)).toEqual([
			"2026-12-28",
			"2026-12-29",
			"2026-12-30",
			"2026-12-31",
			"2027-01-01",
			"2027-01-02",
			"2027-01-03"
		]);
		expect(monday[2].count).toBe(3);
		expect(monday[4].isToday).toBe(true);
		expect(monday[5].isFuture).toBe(true);
		expect(weekOf({}, day, false)[0].key).toBe("2026-12-27");
	});
});

describe("storage", () => {
	const original = globalThis.localStorage;
	const use = (value: unknown) =>
		Object.defineProperty(globalThis, "localStorage", { value, configurable: true });
	afterEach(() => use(original));

	test("recordFlower writes and survives a broken storage", () => {
		const data = new Map<string, string>();
		use({
			getItem: (key: string) => data.get(key) ?? null,
			setItem: (key: string, value: string) => void data.set(key, value)
		});
		recordFlower(new Date(2026, 0, 2));
		recordFlower(new Date(2026, 0, 2));
		expect(readGarden()).toEqual({ "2026-01-02": 2 });
		expect(data.has(GARDEN_KEY)).toBe(true);
		const broken = () => {
			throw new Error("no storage");
		};
		use({ getItem: broken, setItem: broken });
		expect(readGarden()).toEqual({});
		expect(recordFlower(new Date(2026, 0, 2))).toEqual({ "2026-01-02": 1 });
	});
});

test("flowerLook is deterministic", () => {
	expect(flowerLook("a")).toEqual(flowerLook("a"));
	expect(flowerLook(3).colors).toHaveLength(2);
});

test("the component draws the week", () => {
	const html = renderToStaticMarkup(
		createElement(FocusGarden, {
			progress: 0.5,
			active: true,
			log: { [dayKey(new Date())]: 6 }
		})
	);
	expect(html).toContain("+2");
	expect(html.match(/<li[ >]/g)).toHaveLength(7);
});
