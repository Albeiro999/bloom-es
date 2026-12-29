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
		// The outline of the real icons, and the gray of the silver ones.
		expect(filtered).toEqual([
			".bloom-badge--night > img.bloom-badge-real",
			".bloom-badge--porcelain > img.bloom-badge-real",
			".bloom-badge--silver > img.bloom-badge-real",
			".bloom-badge--silver > .bloom-badge-symbol"
		]);
	});
});
