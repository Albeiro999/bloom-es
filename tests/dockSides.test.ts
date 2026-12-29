import { describe, expect, test } from "bun:test";
import { liftsOff } from "../src/components/DockAppItem";
import {
	barBox,
	flightToIcon,
	growBar,
	labelsFit,
	parseDockRadius,
	parseDockShape,
	parseDockSide,
	popupPlace,
	reachEdge,
	rowFit,
	unionRect
} from "../src/dockGeometry";
import { createDockLens } from "../src/dockLens";
import { fromBar } from "../src/iconDrag";

const SCREEN = { width: 1920, height: 600 };
const COLUMN = { width: 600, height: 1080 };

describe("what the settings say", () => {
	test("anything unknown is the Dock of always", () => {
		expect([parseDockSide(null), parseDockSide("top"), parseDockSide("left")]).toEqual([
			"bottom",
			"bottom",
			"left"
		]);
		expect([parseDockShape(null), parseDockShape("floating")]).toEqual(["docked", "floating"]);
		expect(["18", "0", "99", "-3", "round", null].map(parseDockRadius)).toEqual([
			18, 0, 32, 0, 18, 18
		]);
	});
});

describe("the box of the bar", () => {
	test("rests in the middle of its side, apart from the edge if it floats", () => {
		expect(barBox(SCREEN, "bottom", 400, 52)).toEqual({ x: 760, y: 548, width: 400, height: 52 });
		expect(barBox(COLUMN, "left", 400, 52, 8)).toEqual({ x: 8, y: 340, width: 52, height: 400 });
		expect(barBox(COLUMN, "right", 400, 52, 8)).toEqual({
			x: 540,
			y: 340,
			width: 52,
			height: 400
		});
	});

	test("on its way, it covers where it is and where it goes", () => {
		const pill = { x: 943, y: 566, width: 34, height: 34 };
		const rest = barBox(SCREEN, "bottom", 400, 52);
		expect(unionRect(pill, rest)).toEqual(rest);
		expect(unionRect({ ...pill, y: 100 }, rest)).toEqual({
			x: 760,
			y: 100,
			width: 400,
			height: 500
		});
	});

	test("a floating bar takes the clicks of the last pixel of the screen", () => {
		for (const side of ["bottom", "left", "right"] as const) {
			const room = side === "bottom" ? SCREEN : COLUMN;
			const reached = reachEdge(barBox(room, side, 400, 52, 8), side, room);
			if (side === "bottom") expect(reached.y + reached.height).toBe(room.height);
			if (side === "left") expect([reached.x, reached.width]).toEqual([0, 60]);
			if (side === "right") expect(reached.x + reached.width).toBe(room.width);
		}
	});

	test("the lens sticks out towards the desktop", () => {
		const box = { x: 10, y: 10, width: 50, height: 50 };
		expect(growBar(box, "bottom", 5)).toEqual({ x: 10, y: 5, width: 50, height: 55 });
		expect(growBar(box, "left", 5)).toEqual({ x: 10, y: 10, width: 55, height: 50 });
		expect(growBar(box, "right", 5)).toEqual({ x: 5, y: 10, width: 55, height: 50 });
	});
});

describe("what opens from an icon", () => {
	const at = { x: 500, bottom: 70, y: 500 };
	test("goes over it, and inside the window", () => {
		const box = { width: 200, height: 300 };
		expect(popupPlace(at, "bottom", box, SCREEN)).toEqual({ left: 400, bottom: 70 });
		expect(popupPlace({ ...at, x: 20 }, "bottom", box, SCREEN).left).toBe(8);
		expect(popupPlace({ ...at, x: 1910 }, "bottom", box, SCREEN).left).toBe(1712);
	});
	test("goes beside it with the bar at a side", () => {
		const box = { width: 200, height: 300 };
		expect(popupPlace({ ...at, x: 70 }, "left", box, COLUMN)).toEqual({ left: 70, bottom: 430 });
		expect(popupPlace({ ...at, x: 530 }, "right", box, COLUMN).left).toBe(330);
		expect(popupPlace({ ...at, x: 70, y: 20 }, "left", box, COLUMN).bottom).toBe(772);
		expect(popupPlace({ ...at, x: 70, y: 1070 }, "left", box, COLUMN).bottom).toBe(8);
	});
});

describe("labels", () => {
	test("they go before any icon shrinks", () => {
		const names = Array.from({ length: 10 }, () => 120);
		expect(labelsFit(1800, 10, 1, names)).toBe(true);
		expect(labelsFit(1600, 10, 1, names)).toBe(false);
		expect(rowFit(1600, 10, 1)).toBe(1);
		expect(labelsFit(1600, 10, 1, [])).toBe(true);
	});
});

describe("dragging along a column", () => {
	test("down is along the bar, and away from the edge takes the icon out", () => {
		expect(fromBar("bottom", 4, -80)).toEqual({ x: 4, y: -80 });
		expect(fromBar("left", 80, 4)).toEqual({ x: 4, y: -80 });
		expect(fromBar("right", -80, 4)).toEqual({ x: 4, y: -80 });
		expect(liftsOff(false, fromBar("left", 80, 0))).toBe(true);
		expect(liftsOff(false, fromBar("left", -80, 0))).toBe(false);
		expect(liftsOff(false, fromBar("right", -80, 0))).toBe(true);
	});
});

describe("a window that flies to its icon", () => {
	const icon = { x: 900, y: 556, width: 36, height: 36 };
	const second = { x: 1920, y: 0, width: 1920, height: 1080 };
	test("both ends are measured from the corner of the display", () => {
		const shot = { x: 2020, y: 100, width: 800, height: 600 };
		expect(flightToIcon(shot, icon, "bottom", SCREEN, second, 1)).toEqual({
			from: { x: 100, y: 100, width: 800, height: 600 },
			to: { x: 900, y: 1036, width: 36, height: 36 }
		});
		const beside = { x: 556, y: 400, width: 36, height: 36 };
		const flight = flightToIcon(shot, beside, "right", { width: 300, height: 540 }, second, 2);
		expect(flight?.to).toEqual({ x: 1320 + 1112, y: 800, width: 72, height: 72 });
	});
	test("one of another display does not fly", () => {
		const shot = { x: 100, y: 100, width: 800, height: 600 };
		expect(flightToIcon(shot, icon, "bottom", SCREEN, second, 1)).toBeNull();
	});
});

describe("the lens at a side", () => {
	test("opens the column up and down, and the icons grow towards the desktop", () => {
		const globals = globalThis as Record<string, unknown>;
		const before = [globals.requestAnimationFrame, globals.cancelAnimationFrame];
		let next: ((now: number) => void) | null = null;
		globals.requestAnimationFrame = (draw: (now: number) => void) => ((next = draw), 1);
		globals.cancelAnimationFrame = () => void (next = null);
		type Style = Record<string, string>;
		const surface = { style: {} as Style, offsetWidth: 52, offsetHeight: 300 };
		const parts = [26, 74, 122, 170].map((centre) => {
			const dots = { style: {} as Style };
			const box = {
				offsetWidth: 36,
				offsetHeight: 36,
				getBoundingClientRect: () => ({ left: 8, width: 36, top: centre - 18, height: 36 }),
				querySelector: () => dots
			};
			return { style: {} as Style, dots, classList: { contains: () => false }, parentElement: box };
		});
		const bar = { querySelector: () => surface, querySelectorAll: () => parts };
		const lens = createDockLens(() => bar as never, undefined, "left");
		lens.move(26);
		for (let i = 1; next && i < 1000; i++) {
			const draw = next as (now: number) => void;
			next = null;
			draw(i * 6);
		}
		const [first, , , last] = parts;
		expect(first.style.scale).toBe("1.3500");
		const [x, y] = last.style.translate.split(" ").map(parseFloat);
		expect(x).toBe(0);
		expect(y).toBeGreaterThan(5);
		expect(last.dots.style.translate).toStartWith("0px ");
		expect(surface.style.scale).toStartWith("1 1.");
		lens.stop();
		[globals.requestAnimationFrame, globals.cancelAnimationFrame] = before;
	});
});
