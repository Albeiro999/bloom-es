import { describe, expect, test } from "bun:test";
import {
	LC_PRIMARY,
	LC_SECONDARY,
	apcaContrast,
	hexToHsl,
	hexToRgb,
	hslToHex,
	linearToRgb,
	oklchToRgb,
	readableInk,
	readableSurface,
	rgbToHex,
	rgbToLinear,
	rgbToOklab,
	rgbToOklch,
	semanticPalette,
	type Rgb
} from "../src/colorEngine";

/** A sample of all the colors there are, and the ones that are hard to write on. */
const SAMPLE = [0, 51, 102, 128, 153, 170, 204, 255].flatMap((r) =>
	[0, 51, 102, 128, 153, 170, 204, 255].flatMap((g) =>
		[0, 64, 128, 192, 255].map((b) => rgbToHex([r / 255, g / 255, b / 255]))
	)
);
const EXTREMES = ["#ffff00", "#ffffff", "#000000", "#00ffff", "#a3a3a3", "#ff00ff", "#00ff00"];

const contrast = (ink: string, paper: string) =>
	Math.abs(apcaContrast(hexToRgb(ink), hexToRgb(paper)));

/** The color that is seen of `rgba(...)` over an opaque one. */
function seen(css: string, paper: string): string {
	const [r, g, b, alpha] = css.match(/[\d.]+/g)!.map(Number);
	const behind = hexToRgb(paper);
	return rgbToHex(
		[r, g, b].map((c, i) => (c / 255) * alpha + behind[i] * (1 - alpha)) as unknown as Rgb
	);
}

describe("conversions", () => {
	test("OKLab gives the values of its author", () => {
		const lab = (hex: string) => rgbToOklab(hexToRgb(hex)).map((c) => Number(c.toFixed(3)) + 0);
		expect(lab("#ffffff")).toEqual([1, 0, 0]);
		expect(lab("#ff0000")).toEqual([0.628, 0.225, 0.126]);
		expect(lab("#00ff00")).toEqual([0.866, -0.234, 0.179]);
		expect(lab("#0000ff")).toEqual([0.452, -0.032, -0.312]);
	});

	test("OKLCH has the lightness, the chroma and the hue in degrees", () => {
		const [L, C, h] = rgbToOklch(hexToRgb("#ffff00"));
		expect(L).toBeCloseTo(0.968, 3);
		expect(C).toBeCloseTo(0.211, 3);
		expect(h).toBeCloseTo(109.77, 1);
	});

	test("every color comes back as it was", () => {
		for (const hex of [...SAMPLE, ...EXTREMES]) {
			const rgb = hexToRgb(hex);
			expect(rgbToHex(linearToRgb(rgbToLinear(rgb)))).toBe(hex);
			expect(rgbToHex(oklchToRgb(rgbToOklch(rgb)))).toBe(hex);
		}
	});

	test("what a screen cannot show loses chroma, not lightness nor hue", () => {
		const [L, C, h] = rgbToOklch(oklchToRgb([0.7, 0.4, 150]));
		expect(L).toBeCloseTo(0.7, 2);
		expect(C).toBeLessThan(0.3);
		expect(Math.abs(h - 150)).toBeLessThan(2);
	});

	test("HSL goes and comes back, short and unreadable colors included", () => {
		expect(hexToHsl("#007aff")).toEqual({ h: 211, s: 100, l: 50 });
		expect(hexToHsl("#fff")).toEqual({ h: 0, s: 0, l: 100 });
		expect(hexToHsl("nothing")).toEqual({ h: 0, s: 0, l: 0 });
		for (const [h, s, l, hex] of [
			[0, 100, 50, "#ff0000"],
			[360, 100, 50, "#ff0000"],
			[120, 50, 25, "#206020"],
			[240, 0, 60, "#999999"]
		] as const)
			expect(hslToHex(h, s, l)).toBe(hex);
	});
});

describe("APCA", () => {
	test("matches the reference values of its author", () => {
		for (const [ink, paper, lc] of [
			["#888888", "#ffffff", 63.056469930209424],
			["#ffffff", "#888888", -68.54146436644962],
			["#000000", "#aaaaaa", 58.146262578561334],
			["#aaaaaa", "#000000", -56.24113336839742],
			["#112233", "#ddeeff", 91.66830811481631],
			["#ddeeff", "#112233", -93.06770049484275]
		] as const)
			expect(apcaContrast(hexToRgb(ink), hexToRgb(paper))).toBeCloseTo(lc, 6);
	});

	test("too little to be seen counts as nothing", () => {
		expect(apcaContrast([1, 1, 1], [1, 1, 1])).toBe(0);
		expect(apcaContrast(hexToRgb("#223344"), hexToRgb("#112233"))).toBe(0);
	});
});

describe("readableInk", () => {
	test("leaves alone what already reads", () => {
		const white: Rgb = [1, 1, 1];
		expect(readableInk(white, [[0, 0, 0]], 60)).toBe(white);
	});

	test("moves only the lightness, and only what it needs", () => {
		const yellow = hexToRgb("#ffd60a");
		const ink = readableInk(yellow, [[1, 1, 1]], 60);
		const reached = Math.abs(apcaContrast(ink, [1, 1, 1]));
		expect(reached).toBeGreaterThanOrEqual(60);
		expect(reached).toBeLessThan(62);
		expect(Math.abs(rgbToOklch(ink)[2] - rgbToOklch(yellow)[2])).toBeLessThan(4);
	});

	test("a target that cannot be reached gives the most that there is", () => {
		const most = (paper: string) =>
			rgbToHex(readableInk(hexToRgb("#888888"), [hexToRgb(paper)], 106));
		expect([most("#c8c8c8"), most("#606060")]).toEqual(["#000000", "#ffffff"]);
	});
});

describe("readableSurface", () => {
	test("only the mid tones move, and very little", () => {
		for (const hex of ["#000000", "#ffffff", "#ffff00", "#00ffff", "#007aff"])
			expect(rgbToHex(readableSurface(hexToRgb(hex)))).toBe(hex);
		for (const hex of ["#a3a3a3", "#a0a0a0", "#ababab"]) {
			const moved = readableSurface(hexToRgb(hex));
			expect(rgbToHex(moved)).not.toBe(hex);
			expect(Math.abs(rgbToOklch(moved)[0] - rgbToOklch(hexToRgb(hex))[0])).toBeLessThan(0.05);
		}
	});
});

describe("semanticPalette", () => {
	test("has the 28 tokens, all with a color", () => {
		const { tokens } = semanticPalette([0, 0, 0], hexToRgb("#007aff"));
		expect(Object.keys(tokens).sort()).toEqual(
			[
				...[0, 1, 2, 3].map((level) => `--surface-${level}`),
				...["primary", "secondary", "muted", "inverse"].map((ink) => `--ink-${ink}`),
				"--accent",
				"--accent-soft",
				"--accent-ink",
				"--border-subtle",
				"--border-strong",
				"--rim-specular",
				"--rim-shade",
				"--shadow-sm",
				"--shadow-md",
				"--shadow-lg",
				...["ok", "warn", "danger", "info"].flatMap((state) => [
					`--state-${state}`,
					`--state-${state}-soft`
				]),
				"--focus-ring",
				"--scrim"
			].sort()
		);
		expect(Object.keys(tokens)).toHaveLength(28);
		for (const value of Object.values(tokens)) expect(value).toMatch(/#[0-9a-f]{6}|rgba\(/);
	});

	test("text reads on every level, whatever the glass, the accent and the ink asked for", () => {
		for (const glass of [...SAMPLE, ...EXTREMES])
			for (const accent of ["#007aff", glass, "#ffff00"])
				for (const light of [undefined, true, false]) {
					const { tokens } = semanticPalette(hexToRgb(glass), hexToRgb(accent), light);
					const note = `${glass} ${accent} ${light}`;
					for (let level = 0; level < 4; level++) {
						const paper = tokens[`--surface-${level}`];
						expect(contrast(tokens["--ink-primary"], paper), note).toBeGreaterThanOrEqual(
							LC_PRIMARY
						);
						// It is mixed by the browser, and rounded: half a point.
						expect(
							contrast(seen(tokens["--ink-secondary"], paper), paper),
							note
						).toBeGreaterThanOrEqual(LC_SECONDARY - 0.5);
						for (const state of ["ok", "warn", "danger", "info"])
							expect(contrast(tokens[`--state-${state}`], paper), note).toBeGreaterThanOrEqual(
								LC_SECONDARY
							);
						expect(contrast(tokens["--focus-ring"], paper), note).toBeGreaterThanOrEqual(
							LC_SECONDARY
						);
					}
					expect(contrast(tokens["--accent-ink"], tokens["--accent"]), note).toBeGreaterThanOrEqual(
						LC_PRIMARY
					);
				}
	}, 60_000);

	test("the ink asked for stays while it reads, and changes side when it does not", () => {
		const ink = (glass: string, light: boolean) =>
			semanticPalette(hexToRgb(glass), hexToRgb("#007aff"), light).light;
		expect(ink("#38537a", false)).toBe(false);
		expect(ink("#e4ecf1", true)).toBe(true);
		// White on yellow and on cyan, as it was: 19 and 22 points.
		expect(ink("#ffff00", false)).toBe(true);
		expect(ink("#00ffff", false)).toBe(true);
	});

	test("each level is lighter than the one before, black included", () => {
		const { tokens } = semanticPalette([0, 0, 0], hexToRgb("#007aff"));
		const levels = [0, 1, 2, 3].map(
			(level) => rgbToOklch(hexToRgb(tokens[`--surface-${level}`]))[0]
		);
		for (let i = 1; i < 4; i++) expect(levels[i]).toBeGreaterThan(levels[i - 1]);
	});
});
