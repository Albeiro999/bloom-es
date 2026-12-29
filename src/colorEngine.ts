/**
 * Colors the way the eye sees them: OKLCH to move them, and APCA to know
 * whether a text reads on them. Everything is pure; theme.ts paints the result.
 */

/** sRGB, each channel from 0 to 1. */
export type Rgb = readonly [r: number, g: number, b: number];
/** Lightness from 0 to 1, chroma from 0 (gray) to about 0.32, and hue in degrees. */
export type Oklch = readonly [L: number, C: number, h: number];

export interface HSL {
	h: number;
	s: number;
	l: number;
}

/** What `|Lc|` a text needs: 60 to be read at length, 45 when it is large or second to another. */
export const LC_PRIMARY = 60;
export const LC_SECONDARY = 45;
const LC_MUTED = 30;

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [1, 1, 1];
const DARK_INK = "#1c1c1e";

/** #rgb or #rrggbb, with or without the #. A channel that cannot be read is 0. */
export function hexToRgb(hex: string): Rgb {
	const full = hex.replace("#", "").replace(/^(.)(.)(.)$/, "$1$1$2$2$3$3");
	const at = (i: number) => (parseInt(full.slice(i, i + 2), 16) || 0) / 255;
	return [at(0), at(2), at(4)];
}

const each = ([r, g, b]: Rgb, change: (channel: number, i: number) => number): Rgb => [
	change(r, 0),
	change(g, 1),
	change(b, 2)
];
const clamp = (channel: number) => Math.min(1, Math.max(0, channel));
const byte = (channel: number) => Math.round(clamp(channel) * 255);

export const rgbToHex = (rgb: Rgb) =>
	`#${rgb.map((channel) => byte(channel).toString(16).padStart(2, "0")).join("")}`;

export const rgba = (rgb: Rgb, alpha: number) => `rgba(${rgb.map(byte).join(", ")}, ${alpha})`;

/** What is seen of a translucent color over an opaque one. */
const over = (color: Rgb, alpha: number, behind: Rgb) =>
	each(color, (channel, i) => channel * alpha + behind[i] * (1 - alpha));

export function hexToHsl(hex: string): HSL {
	const [r, g, b] = hexToRgb(hex);
	const max = Math.max(r, g, b);
	const d = max - Math.min(r, g, b);
	const l = max - d / 2;
	const s = d && d / (1 - Math.abs(2 * l - 1));
	const h = !d
		? 0
		: max === r
			? ((g - b) / d + 6) % 6
			: max === g
				? (b - r) / d + 2
				: (r - g) / d + 4;
	return { h: Math.round(h * 60), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex(h: number, s: number, l: number): string {
	const light = l / 100;
	const a = (s / 100) * Math.min(light, 1 - light);
	const channel = (n: number) => {
		const k = (n + h / 30) % 12;
		return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
	};
	return rgbToHex([channel(0), channel(8), channel(4)]);
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** sRGB to linear light, and back. */
export const rgbToLinear = (rgb: Rgb) => each(rgb, toLinear);
export const linearToRgb = (linear: Rgb) => each(linear, fromLinear);

/** The matrices of Björn Ottosson: bottosson.github.io/posts/oklab */
export function rgbToOklab(rgb: Rgb): readonly [L: number, a: number, b: number] {
	const [r, g, b] = rgbToLinear(rgb);
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
	];
}

/** Unclamped: outside of 0 to 1, a screen cannot show it. */
function oklabToLinear([L, a, b]: readonly [number, number, number]): Rgb {
	const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	];
}

export function rgbToOklch(rgb: Rgb): Oklch {
	const [L, a, b] = rgbToOklab(rgb);
	return [L, Math.hypot(a, b), ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360];
}

/** Where the screen cannot show that much color, it gives up chroma and keeps lightness and hue. */
export function oklchToRgb([L, C, h]: Oklch): Rgb {
	if (L <= 0) return BLACK;
	if (L >= 1) return WHITE;
	const angle = (h * Math.PI) / 180;
	const at = (chroma: number) =>
		oklabToLinear([L, chroma * Math.cos(angle), chroma * Math.sin(angle)]);
	const fits = (linear: Rgb) => linear.every((c) => c >= -1e-4 && c <= 1 + 1e-4);
	let shown = at(C);
	if (!fits(shown)) {
		let [low, high] = [0, C];
		for (let i = 0; i < 18; i++) {
			const middle = (low + high) / 2;
			if (fits(at(middle))) low = middle;
			else high = middle;
		}
		shown = at(low);
	}
	return linearToRgb(each(shown, clamp));
}

/** APCA 0.1.9 (0.0.98G-4g). Positive for dark text on a light background, negative for the opposite. */
export function apcaContrast(text: Rgb, background: Rgb): number {
	const luminance = ([r, g, b]: Rgb) => {
		const y = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
		return y < 0.022 ? y + (0.022 - y) ** 1.414 : y;
	};
	const [ink, paper] = [luminance(text), luminance(background)];
	if (Math.abs(paper - ink) < 0.0005) return 0;
	const contrast =
		paper > ink ? (paper ** 0.56 - ink ** 0.57) * 1.14 : (paper ** 0.65 - ink ** 0.62) * 1.14;
	if (Math.abs(contrast) < 0.1) return 0;
	return (contrast - Math.sign(contrast) * 0.027) * 100;
}

const weakest = (ink: Rgb, surfaces: readonly Rgb[]) =>
	Math.min(...surfaces.map((surface) => Math.abs(apcaContrast(ink, surface))));

/** As it will be painted: with 8 bits per channel. */
const painted = (color: Oklch) => hexToRgb(rgbToHex(oklchToRgb(color)));

/**
 * The closest color to `ink` that reads on all the `surfaces`: only its
 * lightness moves. When nothing reaches the target, the one that gets closest.
 */
export function readableInk(ink: Rgb, surfaces: readonly Rgb[], target: number): Rgb {
	if (weakest(ink, surfaces) >= target) return ink;
	const [L, C, h] = rgbToOklch(ink);
	const darker = rgbToOklch(surfaces[0])[0] > L;
	// On the side where it already is, unless only the other one gets there.
	const poles = darker ? [BLACK, WHITE] : [WHITE, BLACK];
	const pole =
		poles.find((end) => weakest(end, surfaces) >= target) ??
		poles.sort((a, b) => weakest(b, surfaces) - weakest(a, surfaces))[0];
	let [near, far] = [L, pole === WHITE ? 1 : 0];
	for (let i = 0; i < 16; i++) {
		const middle = (near + far) / 2;
		if (weakest(painted([middle, C, h]), surfaces) >= target) far = middle;
		else near = middle;
	}
	const found = painted([far, C, h]);
	return weakest(found, surfaces) >= target ? found : pole;
}

/**
 * On a mid tone neither white nor black text reads. This is the closest
 * lightness where one of them does.
 */
export function readableSurface(surface: Rgb, target = LC_PRIMARY): Rgb {
	const reads = (color: Rgb) =>
		weakest(WHITE, [color]) >= target || weakest(BLACK, [color]) >= target;
	if (reads(surface)) return surface;
	const [L, C, h] = rgbToOklch(surface);
	for (let step = 0.004; step < 1; step += 0.004)
		for (const lightness of [L - step, L + step]) {
			const color = painted([lightness, C, h]);
			if (reads(color)) return color;
		}
	return surface;
}

/** OKLab's lightness is not even near black, and this one is: both of Ottosson, for Okhsl. */
const K1 = 0.206;
const K2 = 0.03;
const K3 = (1 + K1) / (1 + K2);
const toEven = (L: number) => (K3 * L - K1 + Math.sqrt((K3 * L - K1) ** 2 + 4 * K2 * K3 * L)) / 2;
const fromEven = (e: number) => (e * e + K1 * e) / (K3 * (e + K2));

/** The same color a step closer to the light. */
function raise(surface: Rgb, step: number): Rgb {
	const [L, C, h] = rgbToOklch(surface);
	return painted([fromEven(Math.min(1, toEven(L) + step)), C, h]);
}

/** What the glass and everything on it is painted with. */
export interface Palette {
	/** The opaque color of the glass, the closest one to the asked for where text reads. */
	surface: Rgb;
	ink: Rgb;
	/** Whether the ink is dark, as on light glass. */
	light: boolean;
	/** The ink for what is second to the rest. */
	secondary: string;
	/** The 28 semantic tokens, by the name of their CSS variable. */
	tokens: Record<string, string>;
}

const STATES = { ok: "#30d158", warn: "#ff9f0a", danger: "#ff453a", info: "#0a84ff" };

/**
 * Every color of a theme from two: the one of the glass and the accent.
 * `prefersLight` is the ink it had until now (dark, on light glass); it changes
 * side only if it does not read. `faint` is how opaque the second ink is, at least.
 *
 * shortcut: it is measured on the opaque glass; when it is very transparent, the
 * wallpaper counts too. Measure over it once its colors are known (C-25).
 */
export function semanticPalette(
	glass: Rgb,
	accent: Rgb,
	prefersLight = apcaContrast(BLACK, glass) > -apcaContrast(WHITE, glass),
	faint = prefersLight ? 0.72 : 0.65
): Palette {
	const surface = readableSurface(glass);
	const wanted = prefersLight ? BLACK : WHITE;
	const light = weakest(wanted, [surface]) >= LC_PRIMARY ? prefersLight : !prefersLight;
	const pole = light ? BLACK : WHITE;

	// Each level is closer to the light, until the text would stop reading.
	const surfaces = [surface];
	while (surfaces.length < 4) {
		const last = surfaces[surfaces.length - 1];
		const next = raise(last, light ? 0.02 : 0.045);
		surfaces.push(weakest(pole, [next]) >= LC_PRIMARY ? next : last);
	}

	const ink = readableInk(light ? hexToRgb(DARK_INK) : WHITE, surfaces, LC_PRIMARY);
	/** The ink as faint as asked, or as much as it still reads. */
	const fade = (alpha: number, target: number) => {
		const reads = () =>
			surfaces.every((one) => Math.abs(apcaContrast(over(ink, alpha, one), one)) >= target);
		while (alpha < 1 && !reads()) alpha = Math.min(1, Math.round(alpha * 100 + 1) / 100);
		return rgba(ink, alpha);
	};
	const secondary = fade(faint, LC_SECONDARY);

	const button = readableSurface(readableInk(accent, surfaces, LC_MUTED));
	const shade: Rgb = light ? hexToRgb("#18223a") : BLACK;
	const shadow = (strong: number) => rgba(shade, light ? strong / 2 : strong);
	const states = Object.entries(STATES).map(
		([name, hex]) => [name, readableInk(hexToRgb(hex), surfaces, LC_SECONDARY)] as const
	);

	return {
		surface,
		ink,
		light,
		secondary,
		tokens: {
			...Object.fromEntries(surfaces.map((color, i) => [`--surface-${i}`, rgbToHex(color)])),
			"--ink-primary": rgbToHex(ink),
			"--ink-secondary": secondary,
			"--ink-muted": fade(0.45, LC_MUTED),
			"--ink-inverse": rgbToHex(readableInk(surface, [ink], LC_PRIMARY)),
			"--accent": rgbToHex(button),
			"--accent-soft": rgba(button, 0.16),
			"--accent-ink": rgbToHex(
				weakest(WHITE, [button]) >= LC_PRIMARY
					? WHITE
					: readableInk(hexToRgb(DARK_INK), [button], LC_PRIMARY)
			),
			"--border-subtle": rgba(light ? BLACK : WHITE, 0.12),
			"--border-strong": rgba(light ? BLACK : WHITE, 0.24),
			"--rim-specular": rgba(WHITE, light ? 0.9 : 0.38),
			"--rim-shade": rgba(shade, light ? 0.12 : 0.4),
			"--shadow-sm": `0 1px 3px ${shadow(0.28)}`,
			"--shadow-md": `0 4px 14px ${shadow(0.34)}`,
			"--shadow-lg": `0 12px 36px -6px ${shadow(0.5)}`,
			...Object.fromEntries(states.map(([name, color]) => [`--state-${name}`, rgbToHex(color)])),
			...Object.fromEntries(
				states.map(([name, color]) => [`--state-${name}-soft`, rgba(color, 0.16)])
			),
			"--focus-ring": rgbToHex(readableInk(accent, surfaces, LC_SECONDARY)),
			"--scrim": rgba(shade, light ? 0.22 : 0.45)
		}
	};
}
