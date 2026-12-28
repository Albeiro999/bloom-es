import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BLOOM_APPS, bloomLook, programKey } from "../src/bloomIcons/match";
import { BloomBadge } from "../src/components/BloomBadge";
import { PETALS } from "../src/components/BloomFlower";
import { CATALOG, GARDEN } from "../web/flower.build";
import { hueOf } from "../web/flower.colors";
import { flowerSvg, lookOf, rowSvg } from "../web/flower";
import { PETALS as WORLD_PETALS } from "../web/world/world";

const TONES = ["color", "porcelain", "night", "silver"] as const;
const OTHERS = ["Mi programa", "Ñandú 3", "zzz", "¿?", "", "7", "Contaduría García"];

test("the garden keeps the whole catalog in the order of the rainbow", () => {
	expect(GARDEN).toHaveLength(BLOOM_APPS.length);
	// The way it was sorted in the browser, before it was done while building.
	const sorted = BLOOM_APPS.map((app) => ({ app })).sort((a, b) => hueOf(a) - hueOf(b));
	expect(GARDEN.map((i) => CATALOG[i].id)).toEqual(sorted.map(({ app }) => app.id));
});

test("a name has the same flower as in the program", () => {
	const names = BLOOM_APPS.flatMap((app) => app.names.map((name) => name.replace("=", "")));
	for (const name of [...names, "YouTube Music", "Microsoft Excel (Árabe)", ...OTHERS]) {
		const [ours, real] = [lookOf(name), bloomLook(name)];
		expect(ours.app?.id, name).toBe(real.app?.id);
		if (ours.app || real.app) continue;
		expect([ours.letter, ours.petals], programKey(name)).toEqual([real.letter, real.petals]);
		expect(ours.colors!.length).toBeGreaterThan(1);
	}
});

test("every flower is drawn as the program draws it", () => {
	// The badge draws the symbol of the program, and the page the one already drawn.
	const looks = [
		...BLOOM_APPS.map((app, i) => [{ app }, { app: CATALOG[i] }]),
		...OTHERS.map(lookOf).map((look, i) => [look.app ? bloomLook(OTHERS[i]) : look, look])
	];
	for (const [theirs, look] of looks)
		for (const tone of TONES) {
			const badge = renderToStaticMarkup(createElement(BloomBadge, { look: theirs, tone }));
			const [, inks] = /style="(--a:.*?);--petal/.exec(badge)!;
			const [, petals] = /<svg viewBox="0 0 100 100"[^>]*>(.*?)<\/svg>/s.exec(badge)!;
			const [, symbol] = /<svg class="bloom-badge-symbol"[^>]*>(.*)<\/svg>/s.exec(badge)!;
			const id = /linearGradient id="(.*?)p"/.exec(petals)![1];
			const real = petals
				.replaceAll(id, "")
				.replaceAll(' class="bloom-badge-petals"', "")
				.replace(/><\/(?:path|rect|stop)>/g, "/>");
			const svg = flowerSvg(look, tone);
			expect(svg).toContain(`style="${inks}"`);
			expect(svg).toContain(`sans-serif">${real}<svg x="16.5"`);
			expect(svg).toEndWith(`viewBox="0 0 24 24">${symbol}</svg></svg>`);
		}
});

test("a row of the garden has every symbol, and nothing that two could share", () => {
	const row = rowSvg(CATALOG);
	expect(row.match(/<svg x=/g)).toHaveLength(CATALOG.length);
	expect(row).not.toMatch(/\sid=|url\(#/);
	expect(CATALOG.every(({ symbol }) => symbol.startsWith("<"))).toBe(true);
});

test("Bloom's own flower has its colors in the world too", () => {
	expect(WORLD_PETALS).toEqual(PETALS);
});

test("neither the page nor its flowers bring React", () => {
	const web = path.join(import.meta.dir, "../web");
	const seen = new Set<string>();
	const visit = (file: string) => {
		// It runs while building: see vite.config.ts.
		if (seen.has(file) || !/\.tsx?$/.test(file) || file.endsWith("flower.build.tsx")) return;
		seen.add(file);
		const loader = file.endsWith("x") ? "tsx" : "ts";
		const found = new Bun.Transpiler({ loader }).scanImports(readFileSync(file, "utf8"));
		for (const { path: name, kind } of found) {
			if (kind !== "import-statement") continue;
			expect(name, file).not.toMatch(/^react/);
			if (name.startsWith(".") && !name.includes("?"))
				visit(Bun.resolveSync(name, path.dirname(file)));
		}
	};
	visit(path.join(web, "main.ts"));
	visit(path.join(web, "flower.ts"));
	expect(seen.size).toBeGreaterThan(15);
});
