import { describe, expect, test } from "bun:test";
import { between, minutesAt, posesAt, underFlower, type Mark, type Room } from "../web/story";
import { sow } from "../web/world/garden";

const MARKS: Mark[] = [
	{ at: 400, minutes: 400 },
	{ at: 1800, minutes: 550 },
	{ at: 3600, minutes: 1840 }
];

describe("the day of the site", () => {
	test("each height has its hour, and the ends hold theirs", () => {
		expect(minutesAt(MARKS, 0)).toBe(400);
		expect(minutesAt(MARKS, 400)).toBe(400);
		expect(minutesAt(MARKS, 1100)).toBe(475);
		expect(minutesAt(MARKS, 1800)).toBe(550);
		expect(minutesAt(MARKS, 9000)).toBe(1840);
	});

	test("the flowers rest at each hour and pass by both on the way", () => {
		const ids = ["inicio", "flores", "descargar"];
		const rooms: Room[] = ids.map(() => ({ w: 1440, h: 900, free: 300 }));
		const at = (y: number) => posesAt(ids, between(MARKS, y), rooms);
		// Just left or about to arrive, they are still.
		expect(at(1801)[0]).toEqual(at(2000)[0]);
		expect(at(1800)[0].eye).toBe(0);
		expect(at(400)[0].behind).toBe(1);
		expect(at(1100)[0].behind).toBe(0);
		for (let y = 0; y < 4000; y += 50)
			for (const pose of at(y)) for (const value of Object.values(pose)) expect(value).toBeFinite();
	});

	test("on a phone the flower and its name fit above the words", () => {
		for (const free of [90, 200, 330, 420]) {
			const room: Room = { w: 390, h: 844, free };
			const [flower] = posesAt(["flores"], { from: 0, to: 0, share: 0 }, [room]);
			expect(flower.size).toBeGreaterThanOrEqual(0);
			expect(flower.y + flower.size).toBeLessThanOrEqual(free);
			expect(underFlower(room)).toBeLessThanOrEqual(free);
		}
	});
});

describe("the garden", () => {
	test("has room for the whole catalog, on a phone and on a big screen", () => {
		for (const [width, height] of [
			[390, 230],
			[1440, 240],
			[2560, 390]
		]) {
			const spots = sow(501, width, 700, height);
			expect(spots).toHaveLength(501);
			const last = Math.max(...spots.map(({ y }) => y));
			expect(last - 700).toBeGreaterThan(height * 0.6);
			expect(last - 700).toBeLessThan(height * 1.4);
			for (const { x, size } of spots) {
				expect(x).toBeGreaterThan(-width * 0.05);
				expect(x).toBeLessThan(width * 1.05);
				expect(size).toBeGreaterThan(1);
			}
		}
	});
});
