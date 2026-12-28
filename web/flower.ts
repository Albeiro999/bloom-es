// Bloom's flowers as pictures of their own: the program's drawings, turned into
// SVG files that a canvas, an <img> or a download can use.
import type { BloomLook } from "../src/bloomIcons/match";
import { PETALS, type PetalShape } from "../src/bloomIcons/petals";
import type { BloomIconTone } from "../src/dockIconStyle";
import { CATALOG, GARDEN, PALETTES, type DrawnApp } from "./flower.build";
import { colorsOf, glassColors } from "./flower.colors";
import { hex } from "./world/glass";
import type { FlowerLook } from "./world/world";

const asUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

// How the program finds the flower of a name, as in src/bloomIcons, which brings React:
// tests/webFlower.test.ts compares them.
const words = (text: string) =>
	` ${text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.split(/[^\p{L}\p{N}+#]+/u)
		.filter(Boolean)
		.join(" ")} `;
const programKey = (name: string) => words(name).trim();
const NAMES = CATALOG.flatMap((app) =>
	app.names.map((name) => ({ app, name, whole: name.startsWith("="), text: words(name) }))
);

function inCatalog(name: string): DrawnApp | null {
	const text = words(name);
	let best: (typeof NAMES)[number] | undefined;
	for (const one of NAMES)
		if (
			one.name.length > (best?.name.length ?? 0) &&
			(one.whole ? text === one.text : text.includes(one.text))
		)
			best = one;
	return best?.app ?? null;
}

const hash = (text: string, times: number, from: number) =>
	[...text].reduce((n, char) => (n * times + char.codePointAt(0)!) >>> 0, from);

/**
 * The flower of a name. One outside the catalog takes its colors from the icon in
 * the program; here there is none, so the name itself picks them.
 */
export function lookOf(name: string): BloomLook {
	const app = inCatalog(name);
	if (app) return { app };
	const key = programKey(name);
	const shapes = Object.keys(PETALS) as PetalShape[];
	return {
		app: null,
		letter: ([...key][0] ?? "?").toUpperCase(),
		petals: shapes[hash(key, 31, 0) % shapes.length],
		colors: PALETTES[hash(key, 33, 7) % PALETTES.length]
	};
}

/** Whether the catalog has a flower drawn for that name. */
export const isKnown = (name: string) => inCatalog(name) !== null;

// The same drawing as src/components/BloomBadge.tsx, piece by piece: the test compares them.

/** What the petals and the two inks of the symbol are painted with. */
function paintOf(look: BloomLook, tone: BloomIconTone) {
	const colors = colorsOf(look);
	const ink = look.app?.ink ?? "#fff";
	const [light, deep] = [colors[0], colors[colors.length - 1]];
	return {
		color: { stops: colors, main: ink, soft: `color-mix(in srgb, ${ink} 58%, ${deep})` },
		porcelain: { stops: ["#fff", "#d3d7de"], main: deep, soft: light },
		night: {
			stops: ["#363942", "#15171b"],
			main: `color-mix(in srgb, ${light} 78%, #fff)`,
			soft: `color-mix(in srgb, ${light} 52%, #1d1f25)`
		},
		silver: { stops: ["#f5f6f8", "#c3c7cf"], main: "#1b1d22", soft: "#7f848e" }
	}[tone];
}

const inksOf = (look: BloomLook, tone: BloomIconTone) => {
	const { main, soft } = paintOf(look, tone);
	return `--a:${main};--b:${soft}`;
};

const symbolOf = (look: BloomLook) =>
	look.app
		? (look.app as DrawnApp).symbol
		: `<text x="12" y="12.5" text-anchor="middle" dominant-baseline="central" fill="var(--a)" font-size="19" font-weight="800">${look.letter}</text>`;

function petalsOf(look: BloomLook, tone: BloomIconTone): string {
	const { path } = PETALS[look.app ? look.app.petals : look.petals];
	const { stops } = paintOf(look, tone);
	const colors = colorsOf(look);
	const point = (turn: number) => {
		const angle = (2 * Math.PI * (turn - 0.5)) / colors.length - Math.PI / 2;
		return `${50 + 99 * Math.cos(angle)} ${50 + 99 * Math.sin(angle)}`;
	};
	const fill =
		tone === "color" && look.app?.sectors
			? `<g>${colors.map((color, i) => `<path d="M50 50L${point(i)}A99 99 0 0 1 ${point(i + 1.02)}Z" fill="${color}"/>`).join("")}</g>`
			: `<rect width="100" height="100" fill="url(#p)"/>`;
	return (
		`<defs><linearGradient id="p" x1="0.15" y1="0" x2="0.85" y2="1">${stops.map((color, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${color}"/>`).join("")}</linearGradient>` +
		`<radialGradient id="s" cx="0.3" cy="0.18" r="0.75"><stop stop-color="#fff" stop-opacity="${tone === "night" ? 0.16 : 0.42}"/><stop offset="0.6" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
		`<linearGradient id="r" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff" stop-opacity="0.65"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-opacity="0.18"/></linearGradient>` +
		`<clipPath id="c"><path d="${path}"/></clipPath></defs>` +
		`<g clip-path="url(#c)">${fill}<rect width="100" height="100" fill="url(#s)"/></g>` +
		`<path d="${path}" fill="none" stroke="url(#r)" stroke-width="2"/>`
	);
}

/** The whole icon, or only its symbol. */
export function flowerSvg(
	look: BloomLook,
	tone: BloomIconTone = "color",
	petalsToo = true
): string {
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="256" height="256" style="${inksOf(look, tone)}" font-family="Inter Variable,Segoe UI,sans-serif">` +
		(petalsToo ? petalsOf(look, tone) : "") +
		`<svg x="16.5" y="16.5" width="67" height="67" viewBox="0 0 24 24">${symbolOf(look)}</svg></svg>`
	);
}

const cache = new Map<string, string>();

/** The address of the picture of a name's flower. */
export function flower(name: string, tone: BloomIconTone = "color"): string {
	const key = `${tone} ${programKey(name)}`;
	if (!cache.has(key)) cache.set(key, asUrl(flowerSvg(lookOf(name), tone)));
	return cache.get(key)!;
}

async function pictureOf(svg: string) {
	const picture = new Image();
	picture.src = asUrl(svg);
	await picture.decode();
	return picture;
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
	const picture = await pictureOf(flowerSvg(look, tone, false));
	// It takes the middle two thirds of the icon.
	symbol.getContext("2d")!.drawImage(picture, 42.2, 42.2, 171.6, 171.6, 0, 0, 512, 512);
	const own = tone === "color" ? {} : { heart: HEARTS[tone], deep: HEARTS[tone] };
	return { ...glassColors(look), ...own, finish: tone, symbol };
}

/** A row of symbols for the garden, each in a square of 64. */
export const rowSvg = (apps: DrawnApp[]) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${apps.length * 64}" height="64" font-family="Inter Variable,Segoe UI,sans-serif">${apps
		.map(
			(app, i) =>
				`<svg x="${i * 64 + 3}" y="3" width="58" height="58" viewBox="0 0 24 24" style="${inksOf({ app }, "color")}">${app.symbol}</svg>`
		)
		.join("")}</svg>`;

/** The whole catalog for the garden, by colors, with all the symbols in one picture. */
export async function wholeGarden() {
	const apps = GARDEN.map((i) => CATALOG[i]);
	const columns = Math.ceil(Math.sqrt(apps.length));
	const symbols = square(columns * 64);
	const pen = symbols.getContext("2d")!;
	// A row at a time, so that the page never waits for them.
	for (let row = 0; row * columns < apps.length; row++) {
		const some = apps.slice(row * columns, (row + 1) * columns);
		pen.drawImage(await pictureOf(rowSvg(some)), 0, row * 64);
	}
	return {
		plants: apps.map((app) => glassColors({ app })),
		names: apps.map(({ id }) => id),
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
	const ink = look.app?.ink ?? "#fff";
	return asUrl(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="96" height="96" style="--a:${ink};--b:${ink}99" font-family="Segoe UI,sans-serif"><linearGradient id="g" x2="0" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${deep}"/></linearGradient><rect x="6" y="6" width="88" height="88" rx="20" fill="url(#g)"/><svg x="19" y="19" width="62" height="62" viewBox="0 0 24 24">${symbolOf(look)}</svg></svg>`
	);
}
