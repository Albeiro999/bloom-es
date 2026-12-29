/**
 * The look of Bloom as six axes that do not depend on each other: material,
 * geometry, palette, font, finish of the flowers and motion. A recipe has the six
 * (`bloom-look-recipe`), travels as a `.bloomlook` code, and is marked on <html>.
 *
 * What comes from outside carries only colors, numbers in range and names of
 * options: never CSS nor addresses.
 */
import { hexToHsl } from "./colorEngine";
import {
	FLOWER_FINISHES,
	FLOWER_SHAPES,
	MAX_DEPTH,
	MIN_DEPTH,
	toneOf,
	type BloomIconFinish,
	type FlowerForm,
	type FlowerShape
} from "./dockIconStyle";
import { getBootSettings } from "./hooks/settingsBus";
import {
	MOTION_KEY,
	MOTION_PROFILES,
	applyMotionProfile,
	parseMotionProfile,
	type MotionProfile
} from "./motion";
import { loadStyle } from "./styles/loadStyle";

export { FLOWER_FINISHES, FLOWER_SHAPES } from "./dockIconStyle";

/** The complete styles. Each one is a recipe plus its sheet of CSS over `html[data-style]`. */
export const LOOK_STYLES = [
	"bloom",
	"liquid-glass",
	"vision-spatial",
	"fluent-2",
	"oled-stealth",
	"swiss-bento",
	"tactile-ceramic",
	"warm-paper",
	"nothing-dot-matrix",
	"cyber-hud",
	"botanical-luxury",
	"petalo",
	"pixel",
	"calcomanias",
	"rocio",
	"burbuja",
	"telar"
] as const;
/** What the surfaces are made of. `glass` is the one of always. */
export const MATERIALS = [
	"glass",
	"liquid",
	"frosted",
	"mica",
	"solid",
	"ceramic",
	"paper",
	"sticker",
	"woven"
] as const;
/** Their shape. `flare` is the one of always: hung from the edge of the screen by two curves. */
export const GEOMETRIES = [
	"flare",
	"soft",
	"capsule",
	"sharp",
	"bevel",
	"pixel",
	"scallop"
] as const;
export const FONTS = ["bloom", "system", "condensed"] as const;
const MODES = ["dark", "light", "system", "custom", "adaptive", "wallpaper"] as const;
const ANIMATED = ["off", "aurora", "pulse"] as const;

export type LookStyle = (typeof LOOK_STYLES)[number];
export type Material = (typeof MATERIALS)[number];
export type Geometry = (typeof GEOMETRIES)[number];
export type ThemeAnimated = (typeof ANIMATED)[number];
/** One of Bloom's, or any that is installed: `custom:Cascadia Code`. */
export type LookFont = (typeof FONTS)[number] | `custom:${string}`;

/** The same values as the `bloom-theme-*` settings. */
export interface LookPalette {
	mode: (typeof MODES)[number];
	color: string;
	/** The color of the glass, when it is not the one that comes out of `color`. */
	surface?: string;
	saturation: number;
	brightness: number;
	opacity: number;
	blur: number;
	animated: ThemeAnimated;
}

export interface BloomLookRecipe {
	version: 1;
	/** The name its author gave it. */
	name?: string;
	style: LookStyle;
	material: Material;
	geometry: Geometry;
	palette: LookPalette;
	font: LookFont;
	flowerFinish: BloomIconFinish;
	/** Unsaid, `natural` and 1: each program with its own flower. */
	flowerShape?: FlowerShape;
	flowerDepth?: number;
	motion: MotionProfile;
}

/** Bloom as it comes. */
export const DEFAULT_RECIPE: BloomLookRecipe = {
	version: 1,
	style: "bloom",
	material: "glass",
	geometry: "flare",
	palette: {
		mode: "dark",
		color: "#007aff",
		saturation: 0.5,
		brightness: 0.15,
		opacity: 0.8,
		blur: 20,
		animated: "off"
	},
	font: "bloom",
	flowerFinish: "color",
	motion: "normal"
};

export const RECIPE_KEY = "bloom-look-recipe";
export const FONT_KEY = "bloom-font";
const FINISH_KEY = "bloom-dock-icon-tone";
// The mode at the end: saved one by one, its color is in place by then.
const PALETTE_KEYS = [
	"color",
	"saturation",
	"brightness",
	"opacity",
	"blur",
	"animated",
	"mode"
] as const satisfies readonly (keyof LookPalette)[];
const paletteKey = (name: (typeof PALETTE_KEYS)[number]) => `bloom-theme-${name}`;

/** Every setting a look depends on. */
export const LOOK_KEYS: readonly string[] = [
	RECIPE_KEY,
	...PALETTE_KEYS.map(paletteKey),
	FONT_KEY,
	FINISH_KEY,
	MOTION_KEY
];

// --- From outside: strict ---

export type LookError =
	/** It is not a look, or it is cut. */
	| { code: "format" }
	/** Made with a newer Bloom. */
	| { code: "version" }
	/** Something in it is not allowed. */
	| { code: "value"; field: string };
export type LookResult = { ok: true; recipe: BloomLookRecipe } | { ok: false; error: LookError };

/** Room for the longest recipe there can be, and for a base16 file with its comments. */
const MAX_LENGTH = 8192;
const CODE = "bloomlook1.";

type Check = (value: unknown) => boolean;
const oneOf =
	(options: readonly unknown[]): Check =>
	(value) =>
		options.includes(value);
const between =
	(low: number, high: number): Check =>
	(value) =>
		typeof value === "number" && value >= low && value <= high;
const matches =
	(pattern: RegExp): Check =>
	(value) =>
		typeof value === "string" && pattern.test(value);
const isColor = matches(/^#[0-9a-f]{6}$/i);
// Letters, numbers and spaces: nothing that could close a string of CSS, nor an address.
const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{0,47}$/u;
const isFont: Check = (value) =>
	oneOf(FONTS)(value) ||
	(typeof value === "string" && value.startsWith("custom:") && FONT_NAME.test(value.slice(7)));

const PALETTE_CHECKS: Record<keyof LookPalette, Check> = {
	mode: oneOf(MODES),
	color: isColor,
	surface: isColor,
	saturation: between(0, 1),
	brightness: between(0, 1),
	opacity: between(0.1, 1),
	blur: between(0, 40),
	animated: oneOf(ANIMATED)
};
const RECIPE_CHECKS: Record<Exclude<keyof BloomLookRecipe, "palette">, Check> = {
	version: oneOf([1]),
	name: matches(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '&+!()-]{0,39}$/u),
	style: oneOf(LOOK_STYLES),
	material: oneOf(MATERIALS),
	geometry: oneOf(GEOMETRIES),
	font: isFont,
	flowerFinish: oneOf(FLOWER_FINISHES),
	flowerShape: oneOf(FLOWER_SHAPES),
	flowerDepth: between(MIN_DEPTH, MAX_DEPTH),
	motion: oneOf(MOTION_PROFILES)
};
const OPTIONAL = new Set(["name", "surface", "flowerShape", "flowerDepth"]);

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** The first field that is missing, unknown or not allowed. */
function wrongField(value: Record<string, unknown>, checks: Record<string, Check>) {
	const known = Object.keys(checks);
	return (
		Object.keys(value).find((key) => !known.includes(key)) ??
		known.find((key) => (value[key] === undefined ? !OPTIONAL.has(key) : !checks[key](value[key])))
	);
}

/** A recipe from outside, or what is wrong with it. Nothing is repaired nor skipped. */
export function validateRecipe(value: unknown): LookResult {
	const wrong = (error: LookError): LookResult => ({ ok: false, error });
	if (!isObject(value)) return wrong({ code: "format" });
	const { palette, ...rest } = value;
	if (typeof rest.version === "number" && rest.version > 1) return wrong({ code: "version" });
	const field = wrongField(rest, RECIPE_CHECKS);
	if (field) return wrong({ code: "value", field });
	if (!isObject(palette)) return wrong({ code: "value", field: "palette" });
	const color = wrongField(palette, PALETTE_CHECKS);
	if (color) return wrong({ code: "value", field: `palette.${color}` });
	return { ok: true, recipe: { ...rest, palette: { ...palette } } as unknown as BloomLookRecipe };
}

/** The code to share a recipe. A `.bloomlook` file is this same text. */
export function encodeLook(recipe: BloomLookRecipe): string {
	const bytes = new TextEncoder().encode(JSON.stringify(recipe));
	const base64 = btoa(String.fromCharCode(...bytes));
	return CODE + base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Reads a code, or the recipe itself as JSON. */
export function decodeLook(text: string): LookResult {
	const code = text.trim();
	const format: LookResult = { ok: false, error: { code: "format" } };
	if (code.length > MAX_LENGTH) return format;
	if (/^bloomlook\d+\./.test(code) && !code.startsWith(CODE))
		return { ok: false, error: { code: "version" } };
	try {
		if (code.startsWith("{")) return validateRecipe(JSON.parse(code));
		if (!code.startsWith(CODE)) return format;
		const binary = atob(code.slice(CODE.length).replace(/-/g, "+").replace(/_/g, "/"));
		const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
		return validateRecipe(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
	} catch {
		return format;
	}
}

/** What a base16 file may say besides its 16 colors. None of it is used. */
const BASE16_NOTES = /^(system|name|scheme|slug|author|variant|description)$/;
const BASE16_NAMES = Array.from({ length: 16 }, (_, i) => `base0${i.toString(16).toUpperCase()}`);

/**
 * The 16 colors of a base16 scheme, in YAML (with `palette:` or without it) or in
 * JSON: github.com/tinted-theming/schemes. Null if any is missing, repeated or not
 * a color, or if there is something else in it.
 */
export function parseBase16(text: string): Record<string, string> | null {
	if (text.length > MAX_LENGTH) return null;
	const colors: Record<string, string> = {};
	const add = (key: string, value: unknown) => {
		if (BASE16_NOTES.test(key)) return typeof value === "string";
		const name = key.replace(/[a-f]$/, (digit) => digit.toUpperCase());
		if (!BASE16_NAMES.includes(name) || name in colors) return false;
		const [, hex] = (typeof value === "string" && /^#?([0-9a-f]{6})$/i.exec(value)) || [];
		if (hex) colors[name] = `#${hex.toLowerCase()}`;
		return hex !== undefined;
	};
	const complete = () => (Object.keys(colors).length === 16 ? colors : null);

	if (text.trimStart().startsWith("{")) {
		try {
			const { palette = {}, ...rest } = JSON.parse(text) as Record<string, unknown>;
			if (!isObject(palette)) return null;
			const entries = [...Object.entries(rest), ...Object.entries(palette)];
			return entries.every(([key, value]) => add(key, value)) ? complete() : null;
		} catch {
			return null;
		}
	}
	for (const line of text.split(/\r?\n/)) {
		if (/^\s*(#.*)?$/.test(line) || /^(---|palette:)\s*$/.test(line)) continue;
		const [, key, double, single, plain] =
			/^\s*(\w+)\s*:\s*(?:"([^"]*)"|'([^']*)'|([^"'\s#][^#]*?))\s*(?:#.*)?$/.exec(line) ?? [];
		if (!key || !add(key, double ?? single ?? plain)) return null;
	}
	return complete();
}

/** A palette from the color of its glass and its accent. The texts come out of them, with the
 * contrast they need. */
export function twoColors(
	surface: string,
	color: string,
	over: LookPalette = DEFAULT_RECIPE.palette
): LookPalette {
	const { s, l } = hexToHsl(surface);
	return { ...over, mode: "custom", color, surface, saturation: s / 100, brightness: l / 100 };
}

/** A base16 scheme as the palette of a look: its background is the glass, and its blue the accent. */
export const base16Palette = (colors: Record<string, string>, over?: LookPalette) =>
	twoColors(colors.base00, colors.base0D, over);

// --- From the settings: whatever is there, Bloom draws ---

/** Glass blur in px (0-40). Anything unparsable falls back to 20. */
export function parseBlur(raw: string | null): number {
	const n = parseFloat(raw ?? "");
	return Number.isNaN(n) ? 20 : Math.min(40, Math.max(0, n));
}

/** Animated glass background. Anything unknown falls back to "off". */
export function parseAnimated(raw: string | null): ThemeAnimated {
	return raw === "aurora" || raw === "pulse" ? raw : "off";
}

/** What a setting says now: memory first, since writing the mirror may have failed. */
export function savedSetting(key: string): string | null {
	const value = getBootSettings()?.[key] ?? localStorage.getItem(key);
	return value == null ? null : String(value);
}

/**
 * The look in use. The settings of each axis (`bloom-theme-*`, `bloom-font`,
 * `bloom-dock-icon-tone`, `bloom-motion-profile`) win over the recipe: they are what
 * the controls of Settings change, and the only thing there was before.
 */
export function readRecipe(
	saved: (key: string) => string | null | undefined = savedSetting
): BloomLookRecipe {
	const stored = saved(RECIPE_KEY);
	const decoded = stored ? decodeLook(stored) : null;
	const recipe = decoded?.ok ? decoded.recipe : DEFAULT_RECIPE;
	const { palette } = recipe;

	const text = (name: (typeof PALETTE_KEYS)[number]) => saved(paletteKey(name));
	const part = (name: "saturation" | "brightness" | "opacity") => {
		const value = parseFloat(text(name) ?? "");
		return Number.isNaN(value) ? palette[name] : Math.min(1, Math.max(0, value));
	};
	const color = text("color");
	const mode = text("mode");
	const now: LookPalette = {
		mode: mode == null ? palette.mode : (MODES.find((one) => one === mode) ?? "dark"),
		color: color && /^#?([0-9a-f]{3}){1,2}$/i.test(color) ? color : palette.color,
		saturation: part("saturation"),
		brightness: part("brightness"),
		opacity: part("opacity"),
		blur: text("blur") == null ? palette.blur : parseBlur(text("blur")!),
		animated: text("animated") == null ? palette.animated : parseAnimated(text("animated")!)
	};
	// The glass of the recipe goes with its color: changed by hand, that is the one that counts.
	const same = (["mode", "color", "saturation", "brightness"] as const).every(
		(name) => String(now[name]).toLowerCase() === String(palette[name]).toLowerCase()
	);
	if (same && palette.surface) now.surface = palette.surface;

	const font = saved(FONT_KEY);
	// The tone only knows four finishes: while it is the closest one to the recipe's, that one is on.
	const tone = saved(FINISH_KEY);
	const motion = saved(MOTION_KEY);
	return {
		...recipe,
		palette: now,
		font: isFont(font) ? (font as LookFont) : recipe.font,
		flowerFinish:
			tone === toneOf(recipe.flowerFinish)
				? recipe.flowerFinish
				: (FLOWER_FINISHES.find((one) => one === tone) ?? recipe.flowerFinish),
		motion: motion == null ? recipe.motion : parseMotionProfile(motion)
	};
}

/** How a look draws its flowers. */
export const formOfLook = ({
	flowerFinish,
	flowerShape = "natural",
	flowerDepth = 1
}: BloomLookRecipe): FlowerForm => ({
	finish: flowerFinish,
	shape: flowerShape,
	depth: flowerDepth
});

/** What to save to put a look on, all together (`saveSettings`): the recipe, and the settings
 * of each axis, so that the controls that already exist show it and can change it. */
export function recipeSettings(recipe: BloomLookRecipe): Record<string, string> {
	return {
		...Object.fromEntries(
			PALETTE_KEYS.map((name) => [paletteKey(name), String(recipe.palette[name])])
		),
		[FONT_KEY]: recipe.font,
		[FINISH_KEY]: toneOf(recipe.flowerFinish),
		[MOTION_KEY]: recipe.motion,
		// The last one: by then the rest is in place.
		[RECIPE_KEY]: JSON.stringify(recipe)
	};
}

// --- On the page ---

const FALLBACK_FONTS = `"Segoe UI Variable Text", "Segoe UI", var(--bloom-cjk, "Microsoft YaHei UI"), system-ui, sans-serif`;

/** The value of `--bloom-font`. */
export function fontStack(font: LookFont): string {
	if (font === "system") return FALLBACK_FONTS;
	if (font === "condensed") return `"Bahnschrift Condensed", "Arial Narrow", ${FALLBACK_FONTS}`;
	const inter = `"Inter Variable", ${FALLBACK_FONTS}`;
	return font !== "bloom" && isFont(font) ? `"${font.slice(7)}", ${inter}` : inter;
}

let worn: BloomLookRecipe;

/** Marks the page with the look, for CSS: `data-style`, `data-material`, `data-geometry`,
 * `data-font`, `data-motion`, `--bloom-font` and `--motion-*`, and brings the sheets it needs.
 * theme.ts paints the palette. */
export function hydrateLook(
	recipe: BloomLookRecipe = readRecipe(),
	root = document.documentElement
) {
	root.setAttribute("data-style", recipe.style);
	root.setAttribute("data-material", recipe.material);
	root.setAttribute("data-geometry", recipe.geometry);
	root.setAttribute("data-font", recipe.font.split(":")[0]);
	root.style.setProperty("--bloom-font", fontStack(recipe.font));
	applyMotionProfile(recipe.motion, root);
	// Marked again once its sheets are in: the rim of the Island and the Dock draws itself anew
	// when the mark changes (EdgeSurface.tsx), and until then it measured the corners from before.
	worn = recipe;
	void loadStyle(recipe).then((came) => {
		if (came && worn === recipe) root.setAttribute("data-style", recipe.style);
	});
}
