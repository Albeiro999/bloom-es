import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

/** A window by hand: its frames, its observers, and a canvas that writes down what it is asked. */
let clock = 0;
let frames: ((now: number) => void)[] = [];
let timers: { at: number; run: () => void }[] = [];
let styleReads = 0;
let paths = 0;
let color = "#101010";
const observers: { kind: "size" | "change"; target: unknown; run: (entries?: unknown) => void }[] =
	[];

const globals = globalThis as Record<string, unknown>;
const NAMES = [
	"window",
	"document",
	"requestAnimationFrame",
	"getComputedStyle",
	"Path2D",
	"ResizeObserver",
	"MutationObserver",
	"setTimeout",
	"clearTimeout",
	"performance",
	"matchMedia"
];
const before = Object.fromEntries(NAMES.map((name) => [name, globals[name]]));
const observer = (kind: "size" | "change") =>
	class {
		constructor(private run: (entries: unknown) => void) {}
		observe(target: unknown) {
			observers.push({ kind, target, run: this.run as never });
		}
		disconnect() {
			for (const one of observers.filter(({ run }) => run === this.run))
				observers.splice(observers.indexOf(one), 1);
		}
	};
const page = {};
Object.assign(globals, {
	window: { devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} },
	document: {
		documentElement: page,
		createElementNS: () => ({ setAttribute() {}, getTotalLength: () => 500 })
	},
	requestAnimationFrame: (run: (now: number) => void) => frames.push(run),
	getComputedStyle: (element: { style: object }) => {
		styleReads++;
		return { ...element.style, getPropertyValue: (name: string) => `${name} ${color}` };
	},
	Path2D: class {
		constructor(d?: string) {
			if (d) paths++;
		}
	},
	ResizeObserver: observer("size"),
	MutationObserver: observer("change"),
	setTimeout: (run: () => void, ms: number) => {
		const timer = { at: clock + ms, run };
		timers.push(timer);
		return timer;
	},
	clearTimeout: (timer: never) => void (timers = timers.filter((one) => one !== timer)),
	performance: { now: () => clock }
});
afterAll(() => void Object.assign(globals, before));

const { attachRim, nearRim, rimContour } = await import("../src/components/EdgeSurface");

function surfaceOf(edge: "top" | "bottom" = "top", closed = false, boxed = false) {
	const calls: [name: string, ...args: unknown[]][] = [];
	const context = new Proxy({} as Record<string, unknown>, {
		get:
			(_, name: string) =>
			(...args: unknown[]) => {
				calls.push([name, ...args]);
				return { addColorStop() {} };
			},
		set: () => true
	});
	let [w, h] = [0, 0];
	let resets = 0;
	const canvas = {
		style: {},
		getContext: () => context,
		get width() {
			return w;
		},
		set width(value) {
			resets++;
			w = value;
		},
		get height() {
			return h;
		},
		set height(value) {
			resets++;
			h = value;
		}
	};
	const listeners: Record<string, (event: unknown) => void> = {};
	const parent = {
		className: "bloom",
		style: {
			borderTopLeftRadius: "0px",
			borderTopRightRadius: "0px",
			borderBottomLeftRadius: "18px",
			borderBottomRightRadius: "18px"
		},
		addEventListener: (name: string, run: (event: unknown) => void) => void (listeners[name] = run),
		removeEventListener() {}
	};
	const surface = {
		parentElement: parent,
		style: {},
		...(boxed && {
			getBoundingClientRect: () => ({ left: 0, top: 0, width: 226, height: 40 })
		})
	};
	const light = { current: {} as object };
	const rim = attachRim(
		surface as never,
		canvas as never,
		{ edge, flares: !closed, closed, resolutionScale: 1 },
		light as never
	)!;
	const changed = (target: unknown) =>
		observers
			.filter((one) => one.kind === "change" && one.target === target)
			.forEach((o) => o.run());
	return {
		calls,
		canvas,
		light,
		rim,
		resets: () => resets,
		strokes: () => calls.filter(([name]) => name === "stroke").length,
		resizeTo: (width: number, height: number) =>
			observers
				.find((one) => one.kind === "size" && one.target === surface)!
				.run([{ contentRect: { width, height } }]),
		round: (radius: number) => {
			parent.style.borderBottomLeftRadius = `${radius}px`;
			parent.style.borderBottomRightRadius = `${radius}px`;
			changed(parent);
		},
		retheme: () => changed(page),
		fade: (type: "transitionrun" | "transitionend") =>
			listeners[type]({ type, target: parent, propertyName: "--notch-bg" })
	};
}

/** Lets `ms` go by at so many frames a second, and says how many frames there were. */
function pass(ms: number, hz = 165, each?: () => void) {
	const end = clock + ms;
	let ran = 0;
	while (clock < end) {
		clock += 1000 / hz;
		const due = timers.filter(({ at }) => at <= clock);
		timers = timers.filter(({ at }) => at > clock);
		for (const { run } of due) run();
		each?.();
		const now = frames;
		frames = [];
		if (now.length) ran++;
		for (const run of now) run(clock);
	}
	return ran;
}

beforeEach(() => {
	pass(5000);
	clock += 1000;
	observers.length = 0;
	frames = [];
	timers = [];
	paths = 0;
	color = "#101010";
});

describe("the rim", () => {
	test("is drawn as soon as it has a size, and then nothing happens", () => {
		const { resizeTo, strokes, rim } = surfaceOf();
		resizeTo(226, 40);
		expect(strokes()).toBe(2);
		pass(100);
		styleReads = 0;
		expect(pass(5000)).toBe(0);
		expect([strokes(), styleReads]).toEqual([2, 0]);
		rim.stop();
	});

	test("a change of corners alone is drawn in the next frame, without touching the layout", () => {
		const { resizeTo, round, strokes, rim } = surfaceOf();
		resizeTo(226, 40);
		pass(100);
		round(12);
		expect(strokes()).toBe(2);
		expect(pass(1)).toBe(1);
		expect(strokes()).toBe(4);
		rim.stop();
		const source = readFileSync(
			path.join(import.meta.dir, "../src/components/EdgeSurface.tsx"),
			"utf8"
		);
		expect(source).not.toMatch(/invalidation|"[01]px"/);
	});

	test("corners that move for a while are drawn once per frame, with the value of that frame", () => {
		const { resizeTo, round, strokes, rim } = surfaceOf();
		resizeTo(226, 40);
		pass(100);
		const start = strokes();
		let radius = 18;
		let steps = 0;
		pass(200, 165, () => {
			radius -= 0.25;
			steps++;
			round(radius);
		});
		expect((strokes() - start) / 2).toBe(steps);
		rim.stop();
	});

	test("while its size moves too, the observer draws it and nobody repeats it", () => {
		const { resizeTo, round, strokes, rim } = surfaceOf();
		resizeTo(226, 40);
		pass(100);
		const start = strokes();
		let width = 226;
		let steps = 0;
		// In a real frame: Motion writes, the frame of the rims runs, and then the layout.
		for (let i = 0; i < 30; i++) {
			pass(1, 165, () => round(18 - i / 4));
			resizeTo((width += 5), 40);
			steps++;
		}
		expect((strokes() - start) / 2).toBe(steps);
		rim.stop();
	});

	test("two surfaces share the frame, and one that leaves asks for no more", () => {
		const [one, other] = [surfaceOf(), surfaceOf("bottom")];
		one.resizeTo(226, 40);
		other.resizeTo(500, 52);
		one.round(5);
		other.round(6);
		expect(frames).toHaveLength(1);
		one.rim.stop();
		other.rim.stop();
		pass(20);
		expect(frames).toHaveLength(0);
	});
});

describe("its colors", () => {
	test("follow a fade at 30 frames a second at most, and end in the last one", () => {
		for (const hz of [60, 144, 165, 240]) {
			const { resizeTo, fade, strokes, rim } = surfaceOf();
			resizeTo(226, 40);
			pass(100);
			const [start, made] = [strokes(), paths];
			let step = 0;
			fade("transitionrun");
			pass(1000, hz, () => void (color = `#${String(++step).padStart(6, "0")}`));
			const drawn = (strokes() - start) / 2;
			expect(drawn).toBeLessThanOrEqual(31);
			expect(drawn).toBeGreaterThan(24);
			// The shape did not change: its path is the same one.
			expect(paths).toBe(made);
			color = "#abcdef";
			fade("transitionend");
			pass(10, hz);
			expect((strokes() - start) / 2).toBe(drawn + 1);
			expect(pass(1000, hz)).toBeLessThanOrEqual(2);
			rim.stop();
		}
	});

	test("a theme that leaves them as they were draws nothing", () => {
		const { resizeTo, retheme, strokes, rim } = surfaceOf();
		resizeTo(226, 40);
		pass(100);
		retheme();
		pass(100);
		expect(strokes()).toBe(2);
		color = "#ffffff";
		retheme();
		pass(100);
		expect(strokes()).toBe(4);
		rim.stop();
	});
});

describe("its canvas", () => {
	test("grows by blocks of 64, and erases only what was drawn", () => {
		const { resizeTo, canvas, calls, resets, rim } = surfaceOf();
		resizeTo(610.4, 420.2);
		expect([canvas.width, canvas.height]).toEqual([640, 448]);
		const grown = resets();
		calls.length = 0;
		resizeTo(620, 430);
		expect(resets()).toBe(grown);
		expect(calls.find(([name]) => name === "clearRect")).toEqual(["clearRect", 0, 0, 611, 421]);
		calls.length = 0;
		resizeTo(226, 40);
		resizeTo(230, 40);
		expect(calls.filter(([name]) => name === "clearRect")).toEqual([
			["clearRect", 0, 0, 620, 430],
			["clearRect", 0, 0, 226, 40]
		]);
		rim.stop();
	});

	test("is cut down after two seconds at rest with less than half in use", () => {
		const { resizeTo, canvas, strokes, rim } = surfaceOf();
		resizeTo(610, 420);
		resizeTo(226, 40);
		pass(1900);
		expect([canvas.width, canvas.height]).toEqual([640, 448]);
		// It moved: the two seconds start again.
		resizeTo(230, 40);
		pass(1900);
		expect(canvas.width).toBe(640);
		const start = strokes();
		pass(200);
		expect([canvas.width, canvas.height]).toEqual([256, 64]);
		expect(strokes()).toBe(start + 2);
		pass(5000);
		expect(strokes()).toBe(start + 2);
		rim.stop();
	});

	test("with more than half in use it stays", () => {
		const { resizeTo, canvas, rim } = surfaceOf();
		resizeTo(610, 420);
		resizeTo(610, 300);
		pass(5000);
		expect(canvas.height).toBe(448);
		rim.stop();
	});
});

describe("light and progress", () => {
	test("add their stroke, at 30 frames a second at most", () => {
		const { resizeTo, light, rim, strokes, calls } = surfaceOf();
		resizeTo(226, 40);
		pass(100);
		const start = strokes();
		let x = 0;
		pass(1000, 165, () => {
			light.current = { rimPoint: { x: x++, y: 10 } };
			rim.relight();
		});
		expect((strokes() - start) / 3).toBeLessThanOrEqual(31);
		calls.length = 0;
		light.current = { rimPoint: null, progress: 0.25 };
		rim.relight();
		pass(100);
		// The rim itself, and the progress with its glow.
		expect(strokes()).toBe(4);
		expect(calls.find(([name]) => name === "setLineDash")).toEqual(["setLineDash", [125, 500]]);
		expect(calls.some(([name]) => name === "createRadialGradient")).toBe(false);
		rim.stop();
	});
});

describe("the light of the pointer", () => {
	const root = page as { dataset?: object; getAttribute?: () => null };
	const still = { matches: false };
	globals.matchMedia = () => still;
	beforeEach(() => {
		Object.assign(root, { dataset: {}, getAttribute: () => null });
		still.matches = false;
	});
	const lights = (calls: unknown[][]) =>
		calls.filter(([name]) => name === "createRadialGradient").length;

	test("reaches the rim from near, inside or out, and is told in the pixels of the surface", () => {
		const box = { left: 100, top: 0, width: 400, height: 100 };
		expect(nearRim({ x: 300, y: 50 }, box, 200, 50)).toEqual({ x: 100, y: 25 });
		expect(nearRim({ x: 100, y: 500 }, box, 400, 100)).toBeNull();
		expect(nearRim({ x: 100, y: 250 }, box, 400, 100)).not.toBeNull();
		expect(nearRim({ x: 0, y: 0 }, { ...box, width: 0 }, 400, 100)).toBeNull();
		// In the middle of something big, no side is near.
		expect(
			nearRim({ x: 500, y: 500 }, { left: 0, top: 0, width: 1000, height: 1000 }, 1000, 1000)
		).toBeNull();
	});

	test("comes in, stays without drawing, and goes out by itself", () => {
		const { resizeTo, light, rim, calls, strokes } = surfaceOf("top", false, true);
		resizeTo(226, 40);
		pass(100);
		calls.length = 0;
		light.current = { pointer: { x: 20, y: 38 } };
		rim.relight();
		pass(1000);
		expect(lights(calls)).toBeGreaterThan(1);
		const settled = strokes();
		// The pointer rests there: nothing to do.
		expect(pass(1000)).toBe(0);
		expect(strokes()).toBe(settled);
		light.current = { pointer: null };
		rim.relight();
		pass(1000);
		calls.length = 0;
		expect(pass(1000)).toBe(0);
		rim.relight();
		pass(100);
		expect(lights(calls)).toBe(0);
		rim.stop();
	});

	test("is off to save battery and with the animations off", () => {
		for (const off of ["battery", "motion"]) {
			const { resizeTo, light, rim, calls } = surfaceOf("top", false, true);
			resizeTo(226, 40);
			pass(100);
			if (off === "battery") root.dataset = { batterySaver: "true" };
			else still.matches = true;
			light.current = { pointer: { x: 20, y: 38 } };
			rim.relight();
			pass(500);
			expect(lights(calls)).toBe(0);
			rim.stop();
			root.dataset = {};
		}
	});
});

describe("rimContour", () => {
	const radii = [18, 18, 0, 0].map((radius) => [radius, radius] as const);

	test("hung from the edge it is open, with its flares", () => {
		const open = rimContour(226, 52, radii, "bottom", true, false);
		expect(open).toStartWith("M 0 0 C");
		expect(open).not.toContain("Z");
	});

	test("floating it goes all the way around, with square corners or round ones", () => {
		expect(rimContour(226, 52, radii, "bottom", true, true)).toEndWith("Z");
		const round = [18, 18, 14, 14].map((radius) => [radius, radius] as const);
		const path = rimContour(226, 52, round, "bottom", true, true);
		expect(path).toEndWith("Z");
		expect(path.match(/A /g)).toHaveLength(4);
		// From the top, the corners of the edge are the first two.
		const island = [14, 14, 18, 18].map((radius) => [radius, radius] as const);
		expect(rimContour(226, 52, island, "top", true, true)).toBe(path);
	});
});
