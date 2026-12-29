import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	LANDSCAPE_KEY,
	LANDSCAPES,
	loadLandscape,
	parseLandscape,
	readyLandscape,
	type Landscape
} from "../src/components/scenes";

const SRC = `${import.meta.dir}/../src`;
const read = (path: string) => readFileSync(`${SRC}/${path}`, "utf8");

// Bun does not know `?react`: here an SVG file is a component with what the file has.
for (const file of readdirSync(`${SRC}/weatherArt`)) {
	const inside = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(read(`weatherArt/${file}`))![1];
	mock.module(`${SRC}/weatherArt/${file}?react`, () => ({
		default: () => createElement("svg", { dangerouslySetInnerHTML: { __html: inside } })
	}));
}

const LAYERS = ["Far", "Mid", "Near"] as const;
/** The new ones: the Andes were there before, and are not weighed. */
const DRAWN = LANDSCAPES.filter((id) => id !== "andes");
const markup = {} as Record<Landscape, string[]>;
beforeAll(async () => {
	for (const id of LANDSCAPES) {
		const art = await loadLandscape(id);
		markup[id] = LAYERS.map((layer) => renderToStaticMarkup(createElement(art[layer])));
	}
});
const drawingOf = (id: Landscape) => markup[id].join("");
const idsOf = (id: Landscape) => [...drawingOf(id).matchAll(/ id="([^"]+)"/g)].map(([, at]) => at);

describe("parseLandscape", () => {
	test("each one is itself", () => {
		for (const id of LANDSCAPES) expect(parseLandscape(id)).toBe(id);
	});
	test("anything else is the Andes", () => {
		for (const raw of [null, undefined, "", "Coast", "moon", 3, true, {}, "constructor"])
			expect(parseLandscape(raw)).toBe("andes");
	});
});

describe("the index", () => {
	test("brings no drawing by itself: Settings reads it too", () => {
		const statics = read("components/scenes/index.ts").match(/^import .*$/gm);
		expect(statics).toEqual(['import type { ComponentType } from "react";']);
	});
	test("what has come is there at once", async () => {
		expect(readyLandscape("coast")).toBe(await loadLandscape("coast"));
	});
});

describe("the landscapes", () => {
	test("have their three layers, of the same size", () => {
		for (const id of DRAWN)
			for (const layer of markup[id]) expect(layer).toStartWith('<svg viewBox="-12 0 388 216">');
		for (const layer of markup.andes) expect(layer.length).toBeGreaterThan(1000);
	});
	test("take their colors from the hour and the weather", () => {
		const defined = new Set(read("components/WeatherScene.tsx").match(/(?<=")--wx-[\w-]+(?=":)/g));
		expect(defined.size).toBeGreaterThan(20);
		for (const id of LANDSCAPES) {
			const used = drawingOf(id)
				.match(/var\(--[\w-]+/g)!
				.map((one) => one.slice(4));
			expect(used.filter((name) => !defined.has(name))).toEqual([]);
		}
		for (const id of DRAWN) expect(drawingOf(id)).not.toMatch(/="#[0-9a-f]{3,8}"|rgba?\(|hsla?\(/i);
	});
	test("have a light for each side and something lit at night", () => {
		for (const id of LANDSCAPES) {
			expect(drawingOf(id)).toContain("wx-morning");
			expect(drawingOf(id)).toContain("wx-afternoon");
		}
		for (const id of ["coast", "city", "forest", "plains"] as const)
			expect(drawingOf(id)).toContain("wx-lights");
	});
	test("weigh 14 KB at most, without filters, images or a number that is not one", () => {
		for (const id of DRAWN) {
			expect(Buffer.byteLength(drawingOf(id))).toBeLessThanOrEqual(14 * 1024);
			expect(drawingOf(id)).not.toMatch(/<filter|<image|<animate|NaN|undefined|Infinity/);
		}
	});
	test("never share an id, and what they point to is there", () => {
		const all = LANDSCAPES.flatMap(idsOf);
		expect(new Set(all).size).toBe(all.length);
		for (const id of DRAWN) {
			const own = idsOf(id);
			expect(own.every((one) => one.startsWith(`wx-${id}-`))).toBe(true);
			for (const [, to] of drawingOf(id).matchAll(/(?:url\(|href=")#([^)"]+)/g))
				expect(own).toContain(to);
		}
	});
});

describe("WeatherScene", () => {
	const stored = new Map<string, string>();
	const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
	beforeAll(() => {
		const storage = { getItem: (key: string) => stored.get(key) ?? null };
		Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
	});
	afterAll(() => {
		if (before) Object.defineProperty(globalThis, "localStorage", before);
		else delete (globalThis as { localStorage?: unknown }).localStorage;
	});
	const scene = async (landscape?: Landscape) => {
		const { WeatherScene } = await import("../src/components/WeatherScene");
		const now = { code: 1, hour: 11, sunrise: 6, sunset: 18, south: true, landscape };
		return renderToStaticMarkup(createElement(WeatherScene, now));
	};

	test("draws the Andes as it comes, and the chosen one after", async () => {
		expect(await scene()).toContain('id="wx-illimani"');
		stored.set(LANDSCAPE_KEY, "city");
		const city = await scene();
		expect(city).toContain('id="wx-city-river"');
		expect(city).not.toContain('id="wx-illimani"');
	});
	test("the one it is told to draw goes over the setting", async () => {
		stored.set(LANDSCAPE_KEY, "city");
		expect(await scene("forest")).toContain('id="wx-forest-floor"');
	});
});
