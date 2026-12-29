import { describe, expect, mock, test } from "bun:test";
import {
	DOTS,
	HUD_LAYOUTS,
	HUD_METERS,
	createIslandHandover,
	heatAt,
	hudLook,
	isFloating,
	islandOf,
	levelAt,
	meterLevel,
	parseHudEdge,
	parseHudLayout,
	parseHudMeter,
	pillLift,
	shellSize,
	type IslandHud
} from "../src/hudLayout";

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe("the settings", () => {
	test("know their values, and with any other the bars are the usual ones", () => {
		for (const id of HUD_LAYOUTS) expect(parseHudLayout(id)).toBe(id);
		for (const id of HUD_METERS) expect(parseHudMeter(id)).toBe(id);
		for (const raw of [undefined, null, "", "pill", 3, {}]) {
			expect(parseHudLayout(raw)).toBe("side-reflective");
			expect(parseHudMeter(raw)).toBe("fluid");
			expect(parseHudEdge(raw)).toBe("bottom");
		}
		expect(parseHudEdge("top")).toBe("top");
	});
});

describe("the shape of the card", () => {
	test("a line opens the mixer as the card, and the Island falls back to it", () => {
		expect(hudLook("hairline")).toBe("hairline");
		expect(hudLook("hairline", true)).toBe("side-reflective");
		expect(hudLook("island-unified")).toBe("side-reflective");
		expect(hudLook("radial-dial", true)).toBe("radial-dial");
	});
	test("at the side it is as big as what the mouse hook looks for", () => {
		expect(shellSize("side-reflective")).toEqual({ width: 42, height: 196 });
		expect(shellSize("hairline")).toEqual({ width: 42, height: 196 });
	});
	test("the mixer opens to the side, and over the capsule", () => {
		expect(shellSize("side-reflective", 90)).toEqual({ width: 132, height: 196 });
		expect(shellSize("radial-dial", 90)).toEqual({ width: 214, height: 124 });
		expect(shellSize("horizontal-pill", 90)).toEqual({ width: 240, height: 198 });
	});
	test("only what is away from the sides has to say where it is", () => {
		expect(
			(["side-reflective", "hairline", "horizontal-pill", "radial-dial"] as const).filter(
				isFloating
			)
		).toEqual(["horizontal-pill", "radial-dial"]);
	});
	test("two capsules do not cover each other", () => {
		expect(pillLift(-120)).toBeGreaterThan(48);
		expect(pillLift(120)).toBe(0);
		expect(pillLift(0)).toBe(0);
	});
});

describe("the meters", () => {
	test("show whole pieces, and at least one if there is any level", () => {
		expect(meterLevel("steps-16", "bar", 50)).toBe(50);
		expect(meterLevel("steps-16", "bar", 52)).toBe(50);
		expect(meterLevel("steps-16", "bar", 0.6)).toBe(100 / 16);
		expect(meterLevel("dot-matrix", "row", 1)).toBeCloseTo(100 / DOTS.row);
		for (const meter of HUD_METERS) {
			expect(meterLevel(meter, "dial", 0)).toBe(0);
			expect(meterLevel(meter, "dial", 100)).toBe(100);
		}
		expect(meterLevel("fluid", "bar", 33.3)).toBe(33.3);
	});
	test("go from cool to hot with the colors of the theme", () => {
		expect(heatAt(0)).toBe("color-mix(in oklab, var(--state-ok) 0%, var(--state-info))");
		expect(heatAt(35)).toBe("color-mix(in oklab, var(--state-ok) 100%, var(--state-info))");
		expect(heatAt(85)).toBe("color-mix(in oklab, var(--state-danger) 50%, var(--state-warn))");
		expect(heatAt(400)).toBe(heatAt(100));
		expect(heatAt(-5)).toBe(heatAt(0));
	});
});

describe("levelAt", () => {
	const box = { left: 10, top: 20, width: 100, height: 100 };
	test("upright and lying bars, also past their ends", () => {
		expect(levelAt("bar", box, 0, 120)).toBe(0);
		expect(levelAt("line", box, 0, 45)).toBe(75);
		expect(levelAt("bar", box, 0, 0)).toBe(120);
		expect(levelAt("row", box, 35, 0)).toBe(25);
		expect(levelAt("row", box, 0, 0)).toBe(-10);
	});
	test("the ring goes clockwise from the bottom left", () => {
		expect(levelAt("dial", box, 60, 20)).toBeCloseTo(50);
		expect(levelAt("dial", box, 25, 105)).toBeCloseTo(0);
		expect(levelAt("dial", box, 95, 105)).toBeCloseTo(100);
		// In the opening, the end that is nearer.
		expect(levelAt("dial", box, 55, 120)).toBe(0);
		expect(levelAt("dial", box, 65, 120)).toBe(100);
	});
	test("dragging across the opening does not jump from one end to the other", () => {
		expect(levelAt("dial", box, 65, 120, 4)).toBe(0);
		expect(levelAt("dial", box, 55, 120, 97)).toBe(100);
		expect(levelAt("dial", box, 60, 20, 40)).toBeCloseTo(50);
	});
});

describe("the Island takes the HUD", () => {
	const what: IslandHud = {
		hud: "volume",
		percent: 40,
		muted: false,
		meter: "fluid",
		from: "overlay-1"
	};
	test("of its own display", () => {
		expect(islandOf("overlay")).toBe("main");
		expect(islandOf("overlay-2")).toBe("main-2");
	});
	test("while it answers, the card does not come out", async () => {
		const [send, showCard] = [mock(), mock()];
		const handover = createIslandHandover(send, showCard, 10);
		expect(handover.offer(what)).toBe(true);
		handover.shown("volume");
		await wait(25);
		expect(handover.offer(what)).toBe(true);
		handover.stop();
		expect(send).toHaveBeenCalledTimes(2);
		expect(showCard).not.toHaveBeenCalled();
	});
	test("without an answer the card comes out once, then at once, until it answers again", async () => {
		const showCard = mock();
		const handover = createIslandHandover(() => {}, showCard, 10);
		handover.offer(what);
		handover.offer(what);
		await wait(25);
		expect(showCard.mock.calls).toEqual([["volume"]]);
		expect(handover.offer(what)).toBe(false);
		handover.shown("volume");
		expect(handover.offer(what)).toBe(true);
		handover.stop();
		await wait(25);
		expect(showCard).toHaveBeenCalledTimes(1);
	});
});
