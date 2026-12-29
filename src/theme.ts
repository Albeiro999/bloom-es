import { invoke } from "@tauri-apps/api/core";
import {
	LC_PRIMARY,
	apcaContrast,
	hexToHsl,
	hexToRgb,
	hslToHex,
	rgba,
	rgbToHex,
	rgbToLinear,
	rgbToOklch,
	semanticPalette,
	type Rgb
} from "./colorEngine";
import { ICON_MASK_KEY, parseIconMask } from "./dockIconStyle";
import { listen } from "./tauriEvent";
import { subscribeSetting } from "./hooks/settingsBus";
import {
	LOOK_KEYS,
	fontStack,
	hydrateLook,
	parseAnimated,
	parseBlur,
	readRecipe,
	savedSetting,
	type BloomLookRecipe,
	type LookPalette,
	type ThemeAnimated
} from "./lookEngine";

export { hexToHsl, type HSL } from "./colorEngine";
export { parseAnimated, parseBlur, type ThemeAnimated } from "./lookEngine";

let themeRevision = 0;

/** Text that reads on a color: white, unless the color is too light for it. */
export function textOn(hex: string): "#ffffff" | "#1c1c1e" {
	const [r, g, b] = rgbToLinear(hexToRgb(hex));
	const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return 1.05 / (luminance + 0.05) >= 3 ? "#ffffff" : "#1c1c1e";
}

/** What sets each theme apart. The rest comes out of its two colors. */
interface Glass {
	name: "light" | "dark" | "custom" | "adaptive";
	/** The color of the Island and the Dock, of what opens from them, and of what is opaque. */
	resting: Rgb;
	expanded?: Rgb;
	solid?: Rgb;
	accent: string;
	/** Whether it had dark text until now. Unsaid, the one that reads better. */
	light?: boolean;
	/** How much the lines, the scroll bar and the second text stand out. */
	line: number;
	thumb: number;
	faint: number;
	/** What is known to be behind the glass: it is as opaque as the text needs over it. */
	behind?: readonly Rgb[];
}

/** The opacity asked for, or the least one with which the text reads over those colors. */
function readableOpacity(glass: Rgb, ink: Rgb, opacity: number, behind: readonly Rgb[]): number {
	const reads = (alpha: number) =>
		behind.every((color) => {
			const seen = glass.map((channel, i) => channel * alpha + color[i] * (1 - alpha));
			return Math.abs(apcaContrast(ink, seen as unknown as Rgb)) >= LC_PRIMARY;
		});
	while (opacity < 1 && !reads(opacity)) opacity = Math.min(1, Math.round(opacity * 50 + 1) / 50);
	return opacity;
}

/** A theme as CSS: the 28 semantic tokens of colorEngine.ts, and the `--bloom-*` of always. */
function glassVariables(glass: Glass, opacity: number) {
	const { surface, ink, light, secondary, tokens } = semanticPalette(
		glass.solid ?? glass.resting,
		hexToRgb(glass.accent),
		glass.light,
		glass.faint
	);
	const resting = glass.solid ? glass.resting : surface;
	if (glass.behind) opacity = readableOpacity(surface, ink, opacity, glass.behind);
	const line = (alpha: number) => rgba(hexToRgb(light ? "#000000" : "#ffffff"), alpha);
	const variables: Record<string, string> = {
		...tokens,
		"--bloom-bg": rgba(resting, opacity),
		"--bloom-bg-expanded": rgba(glass.expanded ?? resting, Math.min(1, opacity + 0.12)),
		"--bloom-bg-solid": rgbToHex(surface),
		"--bloom-text": rgbToHex(ink),
		"--bloom-text-muted": secondary,
		"--bloom-border": line(glass.line),
		"--bloom-group-bg": line(0.04),
		"--bloom-accent": glass.accent,
		"--bloom-on-accent": textOn(glass.accent),
		"--bloom-scrollbar-thumb": line(glass.thumb)
	};
	return { variables, light };
}

function paint(root: HTMLElement, glass: Glass, opacity: number) {
	const { variables, light } = glassVariables(glass, opacity);
	for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
	for (const name of ["light", "dark", "custom", "adaptive"])
		root.classList.toggle(`theme-${name}`, name === glass.name);
	root.classList.toggle("light-mode", light);
	root.classList.toggle("dark-mode", !light);
}

const DEFAULT_OPACITY = 0.8;
/** Whether the programs of Windows are light. */
const LIGHT_WINDOWS =
	typeof matchMedia === "function"
		? matchMedia("(prefers-color-scheme: light)")
		: ({ matches: false } as MediaQueryList);

const WHITE_GLASS: Glass = {
	name: "light",
	resting: hexToRgb("#ffffff"),
	expanded: hexToRgb("#f5f5f7"),
	solid: hexToRgb("#f5f5f7"),
	accent: "#007aff",
	light: true,
	line: 0.12,
	thumb: 0.15,
	faint: 0.72
};
const BLACK_GLASS: Glass = {
	name: "dark",
	resting: hexToRgb("#000000"),
	accent: "#007aff",
	light: false,
	line: 0.1,
	thumb: 0.1,
	faint: 0.6
};

type Colors = Pick<LookPalette, "color" | "saturation" | "brightness" | "surface">;

/** Glass with the hue of a color, as saturated and bright as the settings say. */
function tinted(
	name: "custom" | "adaptive",
	{ color, saturation, brightness, surface }: Colors,
	hue = color
): Glass {
	return {
		name,
		resting: hexToRgb(surface ?? hslToHex(hexToHsl(hue).h, saturation * 100, brightness * 100)),
		accent: color,
		light: surface ? undefined : brightness > 0.55,
		line: 0.12,
		thumb: 0.15,
		faint: brightness > 0.55 ? 0.72 : 0.65
	};
}

// At the 80 % it comes with, white over a dark wallpaper is a dirty gray. Whoever moved
// the control keeps what they chose.
const opacityOf = (mode: string, opacity: number) =>
	mode === "light" && opacity === DEFAULT_OPACITY ? 0.94 : opacity;

/** The variables of a look, for a picture of it (LookStudio.tsx). A mode that asks Windows for
 * its color shows the one of the recipe. */
export function lookVariables({ palette, font }: BloomLookRecipe) {
	const mode =
		palette.mode === "system" ? (LIGHT_WINDOWS.matches ? "light" : "dark") : palette.mode;
	const glass =
		mode === "light" ? WHITE_GLASS : mode === "dark" ? BLACK_GLASS : tinted("custom", palette);
	const { variables, light } = glassVariables(glass, opacityOf(mode, palette.opacity));
	return { variables: { ...variables, "--bloom-font": fontStack(font) }, light };
}

/** What `get_wallpaper_palette` answers. */
interface WallpaperPalette {
	dominant: string;
	surface: string;
	accent: string;
	colors: string[];
}

/** Under this chroma a color is a gray, and there is nothing to dress Bloom with. */
const GRAY = 0.035;

/** The colors of the wallpaper, or null when it is gray or they cannot be known. */
async function wallpaperColors(): Promise<WallpaperPalette | null> {
	try {
		const found = await invoke<WallpaperPalette>("get_wallpaper_palette");
		const all = [found.dominant, found.surface, found.accent, ...found.colors];
		if (!all.every((color) => /^#[0-9a-f]{6}$/i.test(color))) return null;
		return rgbToOklch(hexToRgb(found.accent))[1] < GRAY ? null : found;
	} catch {
		return null;
	}
}

export async function applyTheme(
	mode: string,
	customColor: string,
	opacity?: number,
	saturation?: number,
	brightness?: number,
	blur?: number,
	animated?: ThemeAnimated,
	/** The color of the glass in `custom`, instead of the one that comes out of `customColor`. */
	surface?: string
) {
	const revision = ++themeRevision;
	const root = document.documentElement;

	if (opacity === undefined || opacity === null) {
		const cachedOpacity = localStorage.getItem("bloom-theme-opacity");
		opacity = cachedOpacity !== null ? parseFloat(cachedOpacity) : DEFAULT_OPACITY;
	}

	if (saturation === undefined || saturation === null) {
		const cachedSaturation = localStorage.getItem("bloom-theme-saturation");
		saturation = cachedSaturation !== null ? parseFloat(cachedSaturation) : 0.5;
	}

	if (brightness === undefined || brightness === null) {
		const cachedBrightness = localStorage.getItem("bloom-theme-brightness");
		brightness = cachedBrightness !== null ? parseFloat(cachedBrightness) : 0.15;
	}

	if (blur === undefined || blur === null) {
		blur = parseBlur(localStorage.getItem("bloom-theme-blur"));
	}
	root.style.setProperty("--bloom-blur", `${blur}px`);

	if (animated === undefined || animated === null) {
		animated = parseAnimated(localStorage.getItem("bloom-theme-animated"));
	}
	if (animated === "off") root.removeAttribute("data-bloom-anim");
	else root.setAttribute("data-bloom-anim", animated);

	if (mode === "system") mode = LIGHT_WINDOWS.matches ? "light" : "dark";
	opacity = opacityOf(mode, opacity);
	const colors: Colors = { color: customColor, saturation, brightness };

	if (mode === "light") {
		paint(root, WHITE_GLASS, opacity);
	} else if (mode === "custom") {
		paint(root, tinted("custom", { ...colors, surface }), opacity);
	} else if (mode === "wallpaper") {
		const found = await wallpaperColors();
		if (revision !== themeRevision) return;
		// Then the color of Windows, that is always there.
		if (!found)
			return applyTheme("adaptive", customColor, opacity, saturation, brightness, blur, animated);
		paint(
			root,
			{
				...tinted("adaptive", { ...colors, color: found.accent }, found.surface),
				behind: [found.dominant, ...found.colors].map(hexToRgb)
			},
			opacity
		);
	} else if (mode === "adaptive") {
		try {
			const accentHex = await invoke<string>("get_system_accent_color");
			if (revision !== themeRevision) return;
			paint(root, tinted("adaptive", { ...colors, color: accentHex }), opacity);
		} catch (e) {
			if (revision !== themeRevision) return;
			console.error("Failed to apply adaptive theme:", e);
			applyTheme("dark", customColor, opacity, saturation, brightness, blur, animated);
		}
	} else {
		// default/dark
		paint(root, BLACK_GLASS, opacity);
	}
}

/** The same Chinese character is drawn another way in Japan: the font goes by the languages of
 * Windows. */
const CJK_FONTS: Record<string, string> = {
	ja: '"Yu Gothic UI", "Malgun Gothic", "Microsoft YaHei UI"',
	ko: '"Malgun Gothic", "Microsoft YaHei UI", "Yu Gothic UI"',
	zh: '"Microsoft YaHei UI", "Yu Gothic UI", "Malgun Gothic"'
};

export function initTheme() {
	const asian = navigator.languages.find((language) => language.slice(0, 2) in CJK_FONTS) ?? "zh";
	document.documentElement.style.setProperty("--bloom-cjk", CJK_FONTS[asian.slice(0, 2)]);
	// What was saved, and not what a control says while it is being saved: the backend tells
	// only after persisting.
	const values = new Map(LOOK_KEYS.map((key) => [key, savedSetting(key)]));
	let disposed = false;
	let mode = "";
	const applyCurrentTheme = () => {
		const recipe = readRecipe((key) => values.get(key));
		const { color, opacity, saturation, brightness, blur, animated, surface } = recipe.palette;
		mode = recipe.palette.mode;
		hydrateLook(recipe);
		return applyTheme(mode, color, opacity, saturation, brightness, blur, animated, surface);
	};

	applyCurrentTheme();
	const stops = LOOK_KEYS.map((key) =>
		subscribeSetting(key, (value) => {
			values.set(key, value == null ? null : String(value));
			applyCurrentTheme();
		})
	);
	let masked = false;
	const wearMask = (value: unknown) => {
		const mask = parseIconMask(value);
		if (mask === "off" && !masked) return;
		masked = true;
		import("./styles/iconMask").then(
			({ wearIconMask }) => wearIconMask(mask),
			(error) => console.error("Could not load the silhouettes of the icons:", error)
		);
	};
	wearMask(savedSetting(ICON_MASK_KEY));
	stops.push(subscribeSetting(ICON_MASK_KEY, wearMask));
	const accentPromise = listen<string>("system-accent-changed", () => {
		if (!disposed && (mode === "adaptive" || mode === "wallpaper")) applyCurrentTheme();
	});

	// Windows does not tell of a new wallpaper, but the backend notices it when asked, which is
	// cheap: every time the pointer comes, and not more than once each few seconds.
	let asked = -Infinity;
	let wallpaper = "";
	const onPointer = async () => {
		if (mode !== "wallpaper" || performance.now() - asked < 5000) return;
		asked = performance.now();
		const now = JSON.stringify(await wallpaperColors());
		if (!disposed && mode === "wallpaper" && now !== wallpaper) applyCurrentTheme();
		wallpaper = now;
	};
	const page = document.documentElement;
	page.addEventListener?.("pointerenter", onPointer);

	const onWindowsMode = () => {
		if (mode === "system") applyCurrentTheme();
	};
	LIGHT_WINDOWS.addEventListener?.("change", onWindowsMode);

	return () => {
		disposed = true;
		LIGHT_WINDOWS.removeEventListener?.("change", onWindowsMode);
		page.removeEventListener?.("pointerenter", onPointer);
		stops.forEach((stop) => stop());
		accentPromise.then((f) => f());
	};
}
