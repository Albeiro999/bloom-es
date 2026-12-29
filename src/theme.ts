import { invoke } from "@tauri-apps/api/core";
import {
	hexToHsl,
	hexToRgb,
	hslToHex,
	rgba,
	rgbToHex,
	rgbToLinear,
	semanticPalette,
	type Rgb
} from "./colorEngine";
import { listen } from "./tauriEvent";
import { subscribeSetting } from "./hooks/settingsBus";
import {
	LOOK_KEYS,
	hydrateLook,
	parseAnimated,
	parseBlur,
	readRecipe,
	savedSetting,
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
}

/** Paints a theme: the 28 semantic tokens of colorEngine.ts, and the `--bloom-*` of always. */
function paint(root: HTMLElement, glass: Glass, opacity: number) {
	const { surface, ink, light, secondary, tokens } = semanticPalette(
		glass.solid ?? glass.resting,
		hexToRgb(glass.accent),
		glass.light,
		glass.faint
	);
	const resting = glass.solid ? glass.resting : surface;
	const line = (alpha: number) => rgba(hexToRgb(light ? "#000000" : "#ffffff"), alpha);
	const variables = {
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
	// At the 80 % it comes with, white over a dark wallpaper is a dirty gray. Whoever moved
	// the control keeps what they chose.
	if (mode === "light" && opacity === DEFAULT_OPACITY) opacity = 0.94;

	const [s, l] = [saturation, brightness];
	/** Glass with the hue of a color, as saturated and bright as the settings say. */
	const tinted = (name: "custom" | "adaptive", accent: string): Glass => ({
		name,
		resting: hexToRgb(hslToHex(hexToHsl(accent).h, s * 100, l * 100)),
		accent,
		light: l > 0.55,
		line: 0.12,
		thumb: 0.15,
		faint: l > 0.55 ? 0.72 : 0.65
	});

	if (mode === "light") {
		paint(
			root,
			{
				name: "light",
				resting: hexToRgb("#ffffff"),
				expanded: hexToRgb("#f5f5f7"),
				solid: hexToRgb("#f5f5f7"),
				accent: "#007aff",
				light: true,
				line: 0.12,
				thumb: 0.15,
				faint: 0.72
			},
			opacity
		);
	} else if (mode === "custom") {
		const glass = tinted("custom", customColor);
		paint(
			root,
			surface ? { ...glass, resting: hexToRgb(surface), light: undefined } : glass,
			opacity
		);
	} else if (mode === "adaptive") {
		try {
			const accentHex = await invoke<string>("get_system_accent_color");
			if (revision !== themeRevision) return;
			paint(root, tinted("adaptive", accentHex), opacity);
		} catch (e) {
			if (revision !== themeRevision) return;
			console.error("Failed to apply adaptive theme:", e);
			applyTheme("dark", customColor, opacity, saturation, brightness, blur, animated);
		}
	} else {
		// default/dark
		paint(
			root,
			{
				name: "dark",
				resting: hexToRgb("#000000"),
				accent: "#007aff",
				light: false,
				line: 0.1,
				thumb: 0.1,
				faint: 0.6
			},
			opacity
		);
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
	const accentPromise = listen<string>("system-accent-changed", () => {
		if (!disposed && mode === "adaptive") applyCurrentTheme();
	});

	const onWindowsMode = () => {
		if (mode === "system") applyCurrentTheme();
	};
	LIGHT_WINDOWS.addEventListener?.("change", onWindowsMode);

	return () => {
		disposed = true;
		LIGHT_WINDOWS.removeEventListener?.("change", onWindowsMode);
		stops.forEach((stop) => stop());
		accentPromise.then((f) => f());
	};
}
