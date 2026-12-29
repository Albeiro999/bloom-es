import { describe, expect, test } from "bun:test";
import {
	clipToWindow,
	createRegionSender,
	islandShift,
	measureLayoutElements,
	nextRegion,
	notchPillBox,
	padRect,
	parseIslandOffset,
	parseIslandPosition,
	roundedRows,
	unionRect,
	type RegionState
} from "../src/windowRegion";

const empty: RegionState = { key: "", current: [], held: [] };

describe("window region", () => {
	test("pads and clips rectangles to whole pixels inside the window", () => {
		expect(padRect({ x: 10, y: 10, width: 20, height: 20 }, 5)).toEqual({
			x: 5,
			y: 5,
			width: 30,
			height: 30
		});
		expect(clipToWindow({ x: -4.5, y: -10, width: 20.2, height: 30 }, 100, 100)).toEqual({
			x: 0,
			y: 0,
			width: 16,
			height: 20
		});
		// A notch hidden above the window has nothing left to clip to.
		expect(clipToWindow({ x: 10, y: -100, width: 50, height: 60 }, 100, 100)).toBeNull();
	});

	test("one box holds where the pill is and where it goes", () => {
		const closed = { x: 650, y: 0, width: 140, height: 36 };
		const open = { x: 530, y: 0, width: 380, height: 288 };
		expect(unionRect([closed, open])).toEqual(open);
		// Beside it, a bubble; above the window, a pill on its way out.
		expect(unionRect([closed, { x: 800, y: -100, width: 34, height: 34 }])).toEqual({
			x: 650,
			y: -100,
			width: 184,
			height: 136
		});
	});

	test("centers the pill box and pads its sides and bottom", () => {
		// 140x44 pill at scale 1 in a 1440px window, 24px padding.
		expect(notchPillBox(1440, 1, 0, 140, 44, 24)).toEqual({
			x: 626,
			y: 0,
			width: 188,
			height: 68
		});
		// Scale applies to the pill and the padding alike.
		expect(notchPillBox(1440, 2, 0, 140, 44, 24)).toEqual({
			x: 532,
			y: 0,
			width: 376,
			height: 136
		});
	});

	test("the pill goes to a side, moved from there, and never out of the window", () => {
		const beside = { left: 24, right: 24 };
		const at = (position: "left" | "center" | "right", offset = 0, width = 140, beside_ = beside) =>
			islandShift(1440, width, { position, offset }, beside_);
		// The left edge of the pill, from its shift.
		const left = (shift: number, width = 140) => 720 + shift - width / 2;
		expect(at("center")).toBe(0);
		expect(left(at("left"))).toBe(24);
		expect(left(at("right"))).toBe(1440 - 24 - 140);
		expect(left(at("left", 100))).toBe(124);
		expect(at("center", -60)).toBe(-60);
		// Open it is wider, and stays against the same side.
		expect(left(at("left", 0, 520), 520)).toBe(24);
		expect(left(at("left", -400))).toBe(24);
		expect(left(at("right", 400))).toBe(1440 - 24 - 140);
		// With the bubbles of its left side, there is room for them.
		expect(left(at("left", 0, 140, { left: 128, right: 24 }))).toBe(128);
		// Wider than what there is: in the middle.
		expect(at("left", 0, 1420)).toBe(0);
	});

	test("the drawing and the region of a pill to a side agree at any scale", () => {
		for (const scale of [0.8, 1, 1.25, 1.5]) {
			const shift = islandShift(
				1920 / scale,
				380,
				{ position: "right", offset: -30 },
				{ left: 24, right: 24 }
			);
			// Drawn in the middle of the zoomed container, and moved inside of it.
			const drawn = ((1920 / scale - 380) / 2 + shift) * scale;
			const box = notchPillBox(1920, scale, 8, 380, 250, 24, shift);
			expect(box.x + 24 * scale).toBeCloseTo(drawn);
			expect(box.width - 48 * scale).toBeCloseTo(380 * scale);
			// It floats: only its rim is over it, and the edge of the screen is left free.
			expect(box.y).toBeCloseTo(6 * scale);
			expect(box.y + box.height).toBeCloseTo((8 + 250 + 24) * scale);
		}
	});

	test("what is saved wrong is the Island of always", () => {
		expect([null, "middle", "left"].map(parseIslandPosition)).toEqual(["center", "center", "left"]);
		expect([null, "x", "12.4", 900, "-900"].map(parseIslandOffset)).toEqual([0, 0, 12, 400, -400]);
	});

	test("grows at once, and holds the old region while shrinking", () => {
		const small = [{ x: 600, y: 0, width: 200, height: 60 }];
		const big = [{ x: 500, y: 0, width: 400, height: 300 }];

		const first = nextRegion(empty, small, 0, 700);
		expect(first.changed).toBe(true);
		expect(first.rects).toEqual(small);

		// Growing: the new region is sent right away (old one held, but it's inside).
		const grown = nextRegion(first.state, big, 100, 700);
		expect(grown.changed).toBe(true);
		expect(grown.rects).toEqual([...big, ...small]);

		// Shrinking back: the big region is held until 300 + 700 (the small
		// one held while growing is still there too, until 100 + 700).
		const shrinking = nextRegion(grown.state, small, 300, 700);
		expect(shrinking.rects).toEqual([...small, ...small, ...big]);
		expect(shrinking.nextExpiry).toBe(800);

		// After the hold runs out only the small region is left.
		const settled = nextRegion(shrinking.state, small, 1001, 700);
		expect(settled.rects).toEqual(small);
		expect(settled.changed).toBe(true);
		expect(settled.nextExpiry).toBeNull();
	});

	test("the sender clips to the window and sends only changes", () => {
		// The display scale's media query, fired by hand below.
		let scaleChanged = () => {};
		const fakeWindow = {
			innerWidth: 1000,
			innerHeight: 500,
			devicePixelRatio: 1,
			matchMedia: () => ({
				addEventListener: (_: string, listener: () => void) => {
					scaleChanged = listener;
				},
				removeEventListener: () => {}
			})
		};
		(globalThis as { window?: unknown }).window = fakeWindow;
		const sent: unknown[] = [];
		const send = createRegionSender((rects) => sent.push(rects), 700);
		const band = { x: 0, y: 400, width: 1000, height: 150 };
		send([band]);
		// Clipped to the 500px-tall window.
		const clipped = [{ x: 0, y: 400, width: 1000, height: 100 }];
		expect(sent).toEqual([clipped]);
		send([band]);
		expect(sent.length).toBe(1);
		// Off-window rectangles drop out; the region doesn't change.
		send([band, { x: 0, y: 600, width: 10, height: 10 }]);
		expect(sent.length).toBe(1);
		// A display scale change re-sends the same CSS rectangles by itself, so
		// the backend can convert them at the new scale.
		fakeWindow.devicePixelRatio = 1.5;
		scaleChanged();
		expect(sent).toEqual([clipped, clipped]);
	});

	test("measures animated elements at their settled layout box", () => {
		const bubble = {
			style: { transform: "translateX(-28px) scale(0.4)" },
			getBoundingClientRect: () => {
				// Reading must happen with the transform lifted...
				expect(bubble.style.transform).toBe("none");
				return { left: 700, top: 3, width: 30, height: 30 };
			}
		};
		const plain = {
			style: { transform: "" },
			getBoundingClientRect: () => ({ left: 10, top: 0, width: 5, height: 5 })
		};
		const scope = globalThis as { document?: unknown };
		const previous = Object.getOwnPropertyDescriptor(scope, "document");
		Object.defineProperty(scope, "document", {
			value: { querySelectorAll: () => [bubble, plain] },
			configurable: true,
			writable: true
		});
		try {
			expect(measureLayoutElements([[".activity-bubble", 16]])).toEqual([
				{ x: 684, y: -13, width: 62, height: 62 },
				{ x: -6, y: -16, width: 37, height: 37 }
			]);
			// ...and restored before the browser can paint the cleared frame.
			expect(bubble.style.transform).toBe("translateX(-28px) scale(0.4)");
			expect(plain.style.transform).toBe("");
		} finally {
			if (previous) Object.defineProperty(scope, "document", previous);
			else delete scope.document;
		}
	});

	test("reports no change when nothing moved", () => {
		const rects = [{ x: 1, y: 2, width: 3, height: 4 }];
		const a = nextRegion(empty, rects, 0, 700);
		const b = nextRegion(a.state, rects, 50, 700);
		expect(b.changed).toBe(false);
	});

	test("reports a change when only the display scale changed", () => {
		const rects = [{ x: 1, y: 2, width: 3, height: 4 }];
		const a = nextRegion(empty, rects, 0, 700, 1);
		const b = nextRegion(a.state, rects, 50, 700, 1.5);
		expect(b.changed).toBe(true);
		expect(b.rects).toEqual(rects);
	});
});

describe("the region as round as the Island", () => {
	const box = { x: 100, y: 0, width: 200, height: 36 };
	/** How much of a line of the screen the rows cover, and from where. */
	const at = (rows: ReturnType<typeof roundedRows>, y: number) => {
		const row = rows.filter((each) => y >= each.y && y < each.y + each.height);
		const left = Math.min(...row.map((each) => each.x));
		return { left, right: Math.max(...row.map((each) => each.x + each.width)) };
	};

	test("hanging from the edge, it opens at the top and closes at the bottom", () => {
		const rows = roundedRows(box, 18, { flare: 13 });
		// Almost the 13 px of the curve at the edge, and nothing below it.
		expect(at(rows, 0).left).toBeLessThan(100 - 9);
		expect(at(rows, 0).right).toBeGreaterThan(300 + 9);
		expect(at(rows, 14)).toEqual({ left: 100, right: 300 });
		expect(at(rows, 35).left).toBeGreaterThan(100 + 13);
		// Nothing past its height.
		expect(Math.max(...rows.map((row) => row.y + row.height))).toBe(36);
	});

	test("floating, its four corners are round and never cross", () => {
		const rows = roundedRows({ ...box, y: 8 }, 24, "round");
		expect(at(rows, 8)).toEqual(at(rows, 43));
		expect(at(rows, 8).left).toBeGreaterThan(100);
		// A radius over half its height: the rows still cover all of it, once.
		for (let y = 8; y < 44; y++) expect(at(rows, y).left).toBeLessThan(200);
		expect(rows.every((row) => row.width > 0 && row.height >= 0)).toBe(true);
	});
});
