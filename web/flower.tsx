// Bloom's flowers as pictures of their own: the program's drawings, turned into
// SVG files that a canvas, an <img> or a download can use.
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { PETAL_COLORS } from "../src/bloomIcons/flowers";
import { BLOOM_APPS, bloomLook, programKey, type BloomLook } from "../src/bloomIcons/match";
import { BloomBadge } from "../src/components/BloomBadge";
import { PETALS } from "../src/bloomIcons/petals";
import { loadAllSymbols } from "../src/bloomIcons/symbols";
import type { BloomIconTone } from "../src/dockIconStyle";
import { hex, type FlowerLook } from "./world/world";
import type { Color } from "./world/glass";

// The pictures are taken in one go.
await loadAllSymbols();

export { BLOOM_APPS };

function html(node: ReactNode): HTMLElement {
	const box = document.createElement("div");
	const root = createRoot(box);
	flushSync(() => root.render(node));
	const copy = box.cloneNode(true) as HTMLElement;
	root.unmount();
	return copy;
}

const asUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/**
 * The flower of a name. One outside the catalog takes its colors from the icon in
 * the program; here there is none, so the name itself picks them.
 */
export function lookOf(name: string): BloomLook {
	const look = bloomLook(name);
	if (look.app || look.colors) return look;
	const palettes = Object.values(PETAL_COLORS).filter(({ ink }) => !ink);
	const sum = [...programKey(name)].reduce((n, char) => (n * 33 + char.codePointAt(0)!) >>> 0, 7);
	return { ...look, colors: palettes[sum % palettes.length].colors };
}

/** The colors of its petals, light to deep. */
export const colorsOf = (look: BloomLook) => (look.app ? look.app.colors : look.colors!);

/** Whether the catalog has a flower drawn for that name. */
export const isKnown = (name: string) => bloomLook(name).app !== null;

/** The whole icon, or only its symbol. */
export function flowerSvg(
	look: BloomLook,
	tone: BloomIconTone = "color",
	petalsToo = true
): string {
	const badge = html(<BloomBadge look={look} tone={tone} />).firstElementChild as HTMLElement;
	const [petals, symbol] = badge.querySelectorAll(":scope > svg");
	const inks = `--a:${badge.style.getPropertyValue("--a")};--b:${badge.style.getPropertyValue("--b")}`;
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256" style="${inks}" font-family="Inter Variable,Segoe UI,sans-serif">` +
		(petalsToo ? petals.innerHTML : "") +
		`<svg x="16.5" y="16.5" width="67" height="67" viewBox="0 0 24 24">${symbol.innerHTML}</svg></svg>`
	);
}

const cache = new Map<string, string>();

/** The address of the picture of a name's flower. */
export function flower(name: string, tone: BloomIconTone = "color"): string {
	const key = `${tone} ${programKey(name)}`;
	if (!cache.has(key)) cache.set(key, asUrl(flowerSvg(lookOf(name), tone)));
	return cache.get(key)!;
}

/** A color of a gradient, 0 to 1. */
function along(colors: string[], at: number): Color {
	const place = Math.min(0.999, Math.max(0, at)) * (colors.length - 1);
	const [a, b] = [hex(colors[Math.floor(place)]), hex(colors[Math.floor(place) + 1] ?? colors[0])];
	return a.map((v, i) => v + (b[i] - v) * (place % 1)) as unknown as Color;
}

/** The colors of a flower of glass: each petal, the middle and the shade. */
function glassColors(look: BloomLook) {
	const colors = colorsOf(look);
	const { count } = PETALS[look.app ? look.app.petals : look.petals];
	return {
		petals: Array.from({ length: count }, (_, i) => {
			if (look.app?.sectors)
				return hex(colors[Math.floor(((i + 0.5) * colors.length) / count) % colors.length]);
			// As in the icon: the light comes from the top left.
			const turn = (i / count) * 2 * Math.PI;
			return along(colors, 0.5 + (0.27 * Math.sin(turn) - 0.38 * Math.cos(turn)) * 0.95);
		}),
		heart: along(colors, 0.62),
		deep: along(colors, 1)
	};
}

/** Draws the symbol of a flower in a square of a canvas, to its edges. */
async function drawSymbol(
	pen: CanvasRenderingContext2D,
	look: BloomLook,
	tone: BloomIconTone,
	x: number,
	y: number,
	size: number
) {
	const picture = new Image();
	picture.src = asUrl(flowerSvg(look, tone, false));
	await picture.decode();
	// It takes the middle two thirds of the icon.
	pen.drawImage(picture, 42.2, 42.2, 171.6, 171.6, x, y, size, size);
}

const square = (size: number) => {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = size;
	return canvas;
};

const HEARTS = { porcelain: hex("#ffffff"), night: hex("#15171b"), silver: hex("#dfe2e8") };

/** What the flower of glass needs to be the one of a name. */
export async function glassLook(name: string, tone: BloomIconTone): Promise<FlowerLook> {
	const look = lookOf(name);
	const symbol = square(512);
	await drawSymbol(symbol.getContext("2d")!, look, tone, 0, 0, 512);
	const own = tone === "color" ? {} : { heart: HEARTS[tone], deep: HEARTS[tone] };
	return { ...glassColors(look), ...own, finish: tone, symbol };
}

/** Greys first, and then around the rainbow. */
function hueOf(look: BloomLook): number {
	const [r, g, b] = along(colorsOf(look), 0.5);
	const [top, low] = [Math.max(r, g, b), Math.min(r, g, b)];
	if (top - low < 0.13) return top - 2;
	const around =
		top === r
			? ((g - b) / (top - low) + 6) % 6
			: top === g
				? (b - r) / (top - low) + 2
				: (r - g) / (top - low) + 4;
	// It starts at the pinks, so that the reds stay together.
	return (around + 0.6) % 6;
}

/** The whole catalog for the garden, by colors, with all the symbols in one picture. */
export async function wholeGarden() {
	const looks = BLOOM_APPS.map((app) => ({ app })).sort((a, b) => hueOf(a) - hueOf(b));
	const columns = Math.ceil(Math.sqrt(looks.length));
	const symbols = square(columns * 64);
	const pen = symbols.getContext("2d")!;
	// One at a time, so that the page never waits for them.
	for (const [i, look] of looks.entries())
		await drawSymbol(
			pen,
			look,
			"color",
			(i % columns) * 64 + 3,
			Math.floor(i / columns) * 64 + 3,
			58
		);
	return {
		plants: looks.map(glassColors),
		names: looks.map(({ app }) => app.id),
		symbols,
		columns
	};
}

/**
 * The usual kind of icon, a rounded square: what the Dock shows here when the
 * Bloom style is off. The real program shows the icon of each one.
 */
export function tile(name: string): string {
	const look = lookOf(name);
	const colors = colorsOf(look);
	const [light, deep] = [colors[0], colors[colors.length - 1]];
	const symbol = html(<BloomBadge look={look} />).querySelector(".bloom-badge-symbol")!;
	const ink = look.app?.ink ?? "#fff";
	return asUrl(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="96" height="96" style="--a:${ink};--b:${ink}99" font-family="Segoe UI,sans-serif"><linearGradient id="g" x2="0" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${deep}"/></linearGradient><rect x="6" y="6" width="88" height="88" rx="20" fill="url(#g)"/><svg x="19" y="19" width="62" height="62" viewBox="0 0 24 24">${symbol.innerHTML}</svg></svg>`
	);
}
