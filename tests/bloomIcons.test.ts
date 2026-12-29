import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { vividPair } from "../src/bloomIcons/iconColors";
import { BLOOM_APPS, bloomLook, bloomLookOf } from "../src/bloomIcons/match";
import { PETALS } from "../src/bloomIcons/petals";
import { loadAllSymbols } from "../src/bloomIcons/symbols";
import { BloomBadge } from "../src/components/BloomBadge";
import {
	FLOWER_FINISHES,
	FLOWER_SHAPES,
	fillsSquare,
	formOf,
	ICON_MASKS,
	MAX_DEPTH,
	MIN_DEPTH,
	parseIconMask,
	type FlowerForm
} from "../src/dockIconStyle";
import { plateOf, silhouette } from "../src/styles/iconMask";

const id = (name: string, path?: string) => bloomLook(name, path).app?.id ?? null;

describe("catalog", () => {
	test("every program is complete and answers to all its names", () => {
		const ids = new Set<string>();
		for (const app of BLOOM_APPS) {
			expect(ids.has(app.id)).toBe(false);
			ids.add(app.id);
			expect(app.names.length).toBeGreaterThan(0);
			expect(app.symbol).toBeTruthy();
			expect(PETALS[app.petals]).toBeDefined();
			expect(app.colors.length).toBeGreaterThanOrEqual(2);
			for (const color of app.colors) expect(color).toMatch(/^#[0-9a-f]{6}$/);
			for (const name of app.names) {
				expect(name).toBe(name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
				expect(`${name} → ${id(name)}`).toBe(`${name} → ${app.id}`);
			}
			for (const exe of app.exe ?? []) expect(exe).toBe(exe.toLowerCase().replace(/\.exe$/, ""));
		}
	});

	test("every program has its drawing, and only them", async () => {
		const drawn = (await loadAllSymbols()).flatMap(Object.entries);
		expect(drawn.map(([id]) => id).sort()).toEqual(BLOOM_APPS.map((app) => app.id).sort());
		for (const [, symbol] of drawn) expect(symbol).toBeTruthy();
	});

	test("the same program gives the same look, until its flower is changed", () => {
		expect(bloomLook("Spotify")).toBe(bloomLook("Spotify"));
		expect(bloomLook("Spotify", null, { spotify: { color: "red" } })).not.toBe(
			bloomLook("Spotify")
		);
	});

	test("the Dock's own items have their icon", () => {
		for (const own of ["drive", "folder", "custom-folder", "recycle-bin"]) {
			expect(bloomLookOf(own).app?.id).toBe(own);
		}
	});
});

describe("matching", () => {
	test("the longest name wins", () => {
		expect(id("Visual Studio Code")).toBe("vscode");
		expect(id("Visual Studio 2026")).toBe("visual-studio");
		expect(id("YouTube Music")).toBe("youtube-music");
		expect(id("YouTube")).toBe("youtube");
	});

	test("only whole words count", () => {
		expect(id("Operaciones del banco")).toBeNull();
		expect(id("Crossword Puzzle")).toBeNull();
		expect(id("Steamboat")).toBeNull();
	});

	test("accents and case do not matter", () => {
		expect(id("CONFIGURACIÓN")).toBe("settings");
		expect(id("Bloc de Notas")).toBe("notepad");
	});

	test("the program file helps when the name says nothing, except for browsers", () => {
		expect(id("Mi música", "C:\\Apps\\Spotify.exe")).toBe("spotify");
		expect(
			id("Mi tablero", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe")
		).toBeNull();
		expect(id("WhatsApp", "C:\\Program Files\\Google\\Chrome\\Application\\chrome_proxy.exe")).toBe(
			"whatsapp"
		);
	});

	test("Bloom's Settings do not wear the flower of the Settings of Windows", () => {
		for (const name of ["Ajustes", "Settings", "Configuración"])
			expect(id(name, "bloom-settings")).toBe("bloom-settings");
		expect(id("Settings", "C:\\Windows\\SystemSettings.exe")).toBe("settings");
	});

	test("an unknown program keeps the same look every time", () => {
		const look = bloomLook("Ñandú Studio", "C:\\nandu.exe");
		expect(look).toEqual(bloomLook("Ñandú Studio", "D:\\otro\\nandu.exe"));
		expect(look.app).toBeNull();
		expect(look.app === null && look.letter).toBe("N");
		expect(bloomLook("").app === null && (bloomLook("") as { letter: string }).letter).toBe("?");
	});
});

describe("colors of a real icon", () => {
	const image = (...parts: [number, number[]][]) =>
		new Uint8ClampedArray(
			parts.flatMap(([count, rgba]) => Array.from({ length: count }, () => rgba).flat())
		);

	test("the most present vivid color wins over white and grey", () => {
		const pair = vividPair(
			image([700, [255, 255, 255, 255]], [250, [220, 30, 40, 255]], [74, [20, 90, 220, 255]])
		);
		expect(pair?.[0]).toContain("rgb(220 30 40)");
	});

	test("grey icons and transparent pixels give no color", () => {
		expect(vividPair(image([1024, [90, 92, 95, 255]]))).toBeNull();
		expect(vividPair(image([1000, [255, 0, 0, 0]], [24, [30, 30, 30, 255]]))).toBeNull();
	});
});

describe("the shadow of a flower", () => {
	test("is one more copy of its petals, behind them, that turns when they do", () => {
		for (const look of [bloomLook("Spotify"), bloomLook("Mi programa")]) {
			const badge = renderToStaticMarkup(createElement(BloomBadge, { look }));
			const { path: petals } = PETALS[look.app ? look.app.petals : look.petals];
			const [shadow, flower] = badge.split("</svg>");
			expect(shadow).toContain('class="bloom-badge-shadow"');
			expect(shadow).toContain(`<path class="bloom-badge-petals" d="${petals}">`);
			expect(flower).toContain(petals);
		}
	});

	test("no filter draws it: neither the one of the flower nor the one of its symbol", () => {
		const css = readFileSync(
			path.join(import.meta.dir, "../src/components/BloomBadge.css"),
			"utf8"
		);
		const filtered = [...css.matchAll(/([^{}]+)\{[^{}]*filter:[^{}]*\}/g)].map(([, rule]) =>
			rule.replace(/\/\*.*?\*\//gs, "").trim()
		);
		// The outline of the real icons, and the gray of the ones without color.
		expect(filtered).toEqual([
			":is(.bloom-badge--night, .bloom-badge--neon) > img.bloom-badge-real",
			":is(.bloom-badge--porcelain, .bloom-badge--duotone, .bloom-badge--ceramic) > img.bloom-badge-real",
			".bloom-badge--silver > img.bloom-badge-real",
			".bloom-badge--silver > .bloom-badge-symbol",
			".bloom-badge--mono-dot > :is(.bloom-badge-symbol, .bloom-badge-real)"
		]);
	});
});

describe("the ten finishes and the five shapes", () => {
	const draw = (form: Partial<FlowerForm>, name = "Spotify") =>
		renderToStaticMarkup(
			createElement(BloomBadge, {
				look: bloomLook(name),
				form: { finish: "color", shape: "natural", depth: 1, ...form }
			})
		);
	const points = (d: string) =>
		[...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) =>
			Math.hypot(Number(x) - 50, Number(y) - 50)
		);
	const shapeOf = (shape: FlowerForm["shape"], depth = 1) =>
		formOf(PETALS.five, { shape, depth }, { flower: PETALS.eight, dense: PETALS.sun });

	test("each one is another drawing, with no filter nor address outside", () => {
		const all = FLOWER_FINISHES.map((finish) => draw({ finish }));
		expect(new Set(all).size).toBe(10);
		for (const badge of all) expect(badge).not.toMatch(/filter|https?:|<image/);
	});

	test("as it comes, a program keeps its own flower", () => {
		expect(shapeOf("natural")).toBe(PETALS.five);
		expect(shapeOf("natural", 1.4).count).toBe(5);
	});

	test("the shapes of all are the same for each program, and fit where the flower was", () => {
		for (const shape of FLOWER_SHAPES.slice(1)) {
			const path = shapeOf(shape).path;
			expect(draw({ shape }, "Spotify")).toContain(path);
			expect(draw({ shape }, "Mi programa")).toContain(path);
			for (const radius of points(path)) expect(radius).toBeWithin(30, 51);
		}
		const circle = points(shapeOf("circle").path);
		expect(Math.max(...circle) - Math.min(...circle)).toBeLessThan(2.5);
	});

	test("the deeper the petals, the more they stand out, and never past the badge", () => {
		const reach = (depth: number) => {
			const radii = points(shapeOf("natural", depth).path);
			return Math.max(...radii) - Math.min(...radii);
		};
		expect(reach(MIN_DEPTH)).toBeLessThan(reach(1));
		expect(reach(1)).toBeLessThan(reach(MAX_DEPTH));
		for (const petals of Object.values(PETALS)) {
			const { path } = formOf(
				petals,
				{ shape: "natural", depth: MAX_DEPTH },
				{ flower: PETALS.eight, dense: PETALS.sun }
			);
			for (const radius of points(path)) expect(radius).toBeWithin(20, 58);
		}
	});
});

describe("the silhouette of the real icons", () => {
	const SIZE = 32;
	const paint = (at: (x: number, y: number) => number[]) =>
		new Uint8ClampedArray(
			Array.from({ length: SIZE * SIZE }, (_, i) => at(i % SIZE, Math.floor(i / SIZE))).flat()
		);
	const square = (rgb: number[]) =>
		paint((x, y) => {
			const corner = Math.min(x, 31 - x) + Math.min(y, 31 - y) < 4;
			return [...rgb, corner ? 0 : 255];
		});
	const disc = (rgb: number[]) =>
		paint((x, y) => [...rgb, Math.hypot(x - 15.5, y - 15.5) < 13 ? 255 : 0]);

	test("is off unless it is one of the four", () => {
		for (const mask of ICON_MASKS) expect(parseIconMask(mask)).toBe(mask);
		for (const raw of [null, undefined, "", "star", 3, {}]) expect(parseIconMask(raw)).toBe("off");
	});

	test("a square fills it, also with round corners, and a circle does not", () => {
		expect(fillsSquare(square([20, 90, 200]), SIZE)).toBeTrue();
		expect(fillsSquare(disc([20, 90, 200]), SIZE)).toBeFalse();
	});

	test("the plate is pale under a dark icon and deep under a light one, in its own hue", () => {
		expect(plateOf(disc([24, 60, 200]), SIZE)).toMatchObject({ full: false });
		expect(plateOf(disc([24, 60, 200]), SIZE).color).toContain("0.91");
		expect(plateOf(disc([255, 214, 0]), SIZE).color).toContain("0.34");
		// Without color, a gray: dark under white, light under black.
		expect(plateOf(disc([255, 255, 255]), SIZE).color).toBe("#2b2d33");
		expect(plateOf(disc([20, 20, 20]), SIZE).color).toBe("#e3e6eb");
	});

	test("each silhouette is another one, and with `natural` a program keeps the one it has", () => {
		const all = (["circle", "squircle", "flower"] as const).map((mask) => silhouette(mask));
		expect(new Set(all).size).toBe(3);
		for (const one of all) expect(one).toMatch(/^url\("data:image\/svg\+xml,[^"]+"\)$/);
		expect(silhouette("natural", "Steam")).toBe(silhouette("natural", "Steam"));
		const names = ["Steam", "Word", "Discord", "Notas", "Chrome", "Paint", "Slack", "OBS"];
		expect(new Set(names.map((name) => silhouette("natural", name))).size).toBeGreaterThan(3);
	});
});
