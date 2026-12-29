import { describe, expect, test } from "bun:test";
import {
	barBox,
	capsuleRegion,
	capsuleStretch,
	dockMargin,
	parseDockShape,
	shapeAt
} from "../src/dockGeometry";
import {
	padApart,
	parseIslandShape,
	parseWidgets,
	roundedRows,
	toggleWidget,
	unionRect,
	wingCorner
} from "../src/windowRegion";

const holds = (rects: { x: number; y: number; width: number; height: number }[], x: number, y: number) =>
	rects.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);

describe("the shapes that are kept", () => {
	test("anything unknown is the one from the factory", () => {
		expect(parseIslandShape("top-bar")).toBe("top-bar");
		expect(parseIslandShape("round")).toBe("notch");
		expect(parseIslandShape(null)).toBe("notch");
		expect(parseDockShape("shelf-3d")).toBe("shelf-3d");
		expect(parseDockShape("round")).toBe("docked");
	});

	test("a shelf is only at the bottom", () => {
		expect(shapeAt("shelf-3d", "bottom")).toBe("shelf-3d");
		expect(shapeAt("shelf-3d", "left")).toBe("docked");
		expect(shapeAt("split", "left")).toBe("split");
	});

	test("the wing leaves the right corner to the windows, unless it is asked for", () => {
		expect(wingCorner("center")).toBe("left");
		expect(wingCorner("right")).toBe("right");
	});
});

describe("the region of the Island", () => {
	const box = { x: 0, y: 0, width: 100, height: 40 };

	test("a wing is straight against the side of the screen", () => {
		const left = roundedRows(box, 18, { flare: 0 }, "left");
		expect(holds(left, 0, 39)).toBe(true);
		expect(holds(left, 99, 39)).toBe(false);
		const right = roundedRows(box, 18, { flare: 0 }, "right");
		expect(holds(right, 0, 39)).toBe(false);
		expect(holds(right, 99, 39)).toBe(true);
	});

	test("without a side, both corners are round", () => {
		const both = roundedRows(box, 18, { flare: 0 });
		expect(holds(both, 0, 39)).toBe(false);
		expect(holds(both, 99, 39)).toBe(false);
		expect(holds(both, 50, 39)).toBe(true);
	});
});

describe("the capsules of the Dock", () => {
	const room = { width: 1280, height: 420 };
	const [start, pins] = [
		{ x: 280, y: 364, width: 52, height: 52 },
		{ x: 340, y: 364, width: 484, height: 52 }
	];

	test("the pad is around the row and not in the gaps", () => {
		expect(padApart([start, pins], 24)).toEqual([
			{ x: 256, y: 340, width: 76, height: 100 },
			{ x: 340, y: 340, width: 508, height: 100 }
		]);
	});

	test("clicks go through the gap, but not through what is under a capsule", () => {
		const region = capsuleRegion([start, pins], "bottom", room, 126, 24);
		expect(holds(region, 336, 390)).toBe(false);
		expect(holds(region, 300, 390)).toBe(true);
		expect(holds(region, 300, 419)).toBe(true);
		// Over the bar, where the names and the previews are.
		expect(holds(region, 336, 320)).toBe(true);
		expect(holds(region, 336, 290)).toBe(false);
	});

	test("at both sides of the screen too", () => {
		const column = (side: "left" | "right") => {
			const { x, width } = barBox({ width: 420, height: 800 }, side, 400, 52, 4);
			const boxes = [
				{ x, y: 100, width, height: 52 },
				{ x, y: 160, width, height: 300 }
			];
			return capsuleRegion(boxes, side, { width: 420, height: 800 }, 330, 24);
		};
		expect(holds(column("left"), 0, 120)).toBe(true);
		expect(holds(column("left"), 20, 156)).toBe(false);
		expect(holds(column("left"), 200, 156)).toBe(true);
		expect(holds(column("right"), 419, 120)).toBe(true);
		expect(holds(column("right"), 400, 156)).toBe(false);
		expect(holds(column("right"), 200, 156)).toBe(true);
	});

	test("it leaves what the backend keeps for it", () => {
		const bar = barBox(room, "bottom", 600, 52, dockMargin("split"));
		expect(room.height - bar.y).toBe(56);
		expect(dockMargin("shelf-3d")).toBe(0);
		expect(dockMargin("borderless")).toBe(0);
	});

	test("the glass goes with its icons under the lens", () => {
		const still = { moved: 0, size: 36, scale: 1 };
		expect(capsuleStretch(still, still, 100)).toEqual({ moved: 0, scale: 1 });
		// The last one grows 18 px, half to each side, and 11 px away.
		const last = { moved: 11, size: 36, scale: 1.5 };
		expect(capsuleStretch(still, last, 100)).toEqual({ moved: 10, scale: 1.2 });
		// All of it moves together.
		const moved = { moved: 7, size: 36, scale: 1 };
		expect(capsuleStretch(moved, moved, 100)).toEqual({ moved: 7, scale: 1 });
	});

	test("the box of them all", () => {
		expect(unionRect([start, pins])).toEqual({ x: 280, y: 364, width: 544, height: 52 });
	});
});

describe("what is pinned to the desktop", () => {
	test("what is not a list of widgets is nothing", () => {
		expect(parseWidgets(null)).toEqual([]);
		expect(parseWidgets("{")).toEqual([]);
		expect(parseWidgets('{"kind":"notes"}')).toEqual([]);
		expect(parseWidgets('[null,{"kind":"notes"}]')).toHaveLength(1);
	});

	test("one goes under the other, and comes off with the same button", () => {
		const one = toggleWidget([], "weather", 800);
		expect(one).toEqual([
			{ id: "weather", kind: "weather", x: 32, y: 64, width: 380, height: 274 }
		]);
		const two = toggleWidget(one, "calendar", 800);
		expect(two[1]).toMatchObject({ x: 32, y: 354 });
		expect(toggleWidget(two, "weather", 800)).toEqual([two[1]]);
	});

	test("in another column when there is no room", () => {
		const two = toggleWidget(toggleWidget([], "weather", 500), "calendar", 500);
		expect(two[1]).toMatchObject({ x: 428, y: 64 });
	});

	test("the cards stay as they are", () => {
		const card = { id: "a", kind: "card", x: 500, y: 90, width: 200, height: 100, card_id: "a" } as const;
		expect(toggleWidget(toggleWidget([card], "notes", 800), "notes", 800)).toEqual([card]);
	});
});
