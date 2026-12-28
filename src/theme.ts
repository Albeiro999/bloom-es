import { invoke } from "@tauri-apps/api/core";
import { listen } from "./tauriEvent";
import { getBootSettings, subscribeSetting } from "./hooks/settingsBus";

let themeRevision = 0;

// Convert a hex color string to rgba with a specified alpha
function hexToRgba(hex: string, alpha: number): string {
	hex = hex.replace("#", "");
	if (hex.length === 3) {
		hex = hex
			.split("")
			.map((char) => char + char)
			.join("");
	}
	const r = parseInt(hex.substring(0, 2), 16) || 0;
	const g = parseInt(hex.substring(2, 4), 16) || 0;
	const b = parseInt(hex.substring(4, 6), 16) || 0;
	return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface HSL {
	h: number;
	s: number;
	l: number;
}

// Convert Hex to HSL
export function hexToHsl(hex: string): HSL {
	hex = hex.replace("#", "");
	if (hex.length === 3) {
		hex = hex
			.split("")
			.map((char) => char + char)
			.join("");
	}
	const r = (parseInt(hex.substring(0, 2), 16) || 0) / 255;
	const g = (parseInt(hex.substring(2, 4), 16) || 0) / 255;
	const b = (parseInt(hex.substring(4, 6), 16) || 0) / 255;

	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	let h = 0;
	let s = 0;
	const l = (max + min) / 2;

	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		switch (max) {
			case r:
				h = (g - b) / d + (g < b ? 6 : 0);
				break;
			case g:
				h = (b - r) / d + 2;
				break;
			case b:
				h = (r - g) / d + 4;
				break;
		}
		h /= 6;
	}

	return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

// Convert HSL back to Hex color string
function hslToHex(h: number, s: number, l: number): string {
	s /= 100;
	l /= 100;
	const c = (1 - Math.abs(2 * l - 1)) * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = l - c / 2;
	let r = 0,
		g = 0,
		b = 0;

	if (0 <= h && h < 60) {
		r = c;
		g = x;
		b = 0;
	} else if (60 <= h && h < 120) {
		r = x;
		g = c;
		b = 0;
	} else if (120 <= h && h < 180) {
		r = 0;
		g = c;
		b = x;
	} else if (180 <= h && h < 240) {
		r = 0;
		g = x;
		b = c;
	} else if (240 <= h && h < 300) {
		r = x;
		g = 0;
		b = c;
	} else if (300 <= h && h < 360) {
		r = c;
		g = 0;
		b = x;
	}

	const toHex = (val: number) => {
		const hexVal = Math.round((val + m) * 255).toString(16);
		return hexVal.length === 1 ? "0" + hexVal : hexVal;
	};

	return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Text that reads on a color: white, unless the color is too light for it. */
export function textOn(hex: string): "#ffffff" | "#1c1c1e" {
	const full = hex.replace("#", "").replace(/^(.)(.)(.)$/, "$1$1$2$2$3$3");
	const [r, g, b] = [0, 2, 4].map((i) => {
		const c = (parseInt(full.slice(i, i + 2), 16) || 0) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return 1.05 / (luminance + 0.05) >= 3 ? "#ffffff" : "#1c1c1e";
}

function setAccent(root: HTMLElement, hex: string) {
	root.style.setProperty("--bloom-accent", hex);
	root.style.setProperty("--bloom-on-accent", textOn(hex));
}

// Glass blur in px (0-40). Anything unparsable falls back to 20.
export function parseBlur(raw: string | null): number {
	const n = parseFloat(raw ?? "");
	if (Number.isNaN(n)) return 20;
	return Math.min(40, Math.max(0, n));
}

export type ThemeAnimated = "off" | "aurora" | "pulse";

// Animated glass background. Anything unknown falls back to "off".
export function parseAnimated(raw: string | null): ThemeAnimated {
	return raw === "aurora" || raw === "pulse" ? raw : "off";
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
	animated?: ThemeAnimated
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

	const op = opacity;
	const opExpanded = Math.min(1.0, opacity + 0.12);

	if (mode === "light") {
		root.style.setProperty("--bloom-bg", `rgba(255, 255, 255, ${op})`);
		root.style.setProperty("--bloom-bg-expanded", `rgba(245, 245, 247, ${opExpanded})`);
		root.style.setProperty("--bloom-bg-solid", "#f5f5f7");
		root.style.setProperty("--bloom-text", "#1c1c1e");
		root.style.setProperty("--bloom-text-muted", "rgba(28, 28, 30, 0.72)");
		root.style.setProperty("--bloom-border", "rgba(0, 0, 0, 0.12)");
		root.style.setProperty("--bloom-group-bg", "rgba(0, 0, 0, 0.04)");
		setAccent(root, "#007aff");
		root.style.setProperty("--bloom-scrollbar-thumb", "rgba(0, 0, 0, 0.15)");
		root.classList.add("light-mode");
		root.classList.remove("dark-mode");
		root.classList.add("theme-light");
		root.classList.remove("theme-dark", "theme-custom", "theme-adaptive");
	} else if (mode === "custom") {
		const hsl = hexToHsl(customColor);
		hsl.s = saturation * 100;
		hsl.l = brightness * 100;
		const finalBgColor = hslToHex(hsl.h, hsl.s, hsl.l);
		const isLight = brightness > 0.55;

		root.style.setProperty("--bloom-bg", hexToRgba(finalBgColor, op));
		root.style.setProperty("--bloom-bg-expanded", hexToRgba(finalBgColor, opExpanded));
		root.style.setProperty("--bloom-bg-solid", finalBgColor);
		root.style.setProperty("--bloom-text", isLight ? "#1c1c1e" : "#ffffff");
		root.style.setProperty(
			"--bloom-text-muted",
			isLight ? "rgba(28, 28, 30, 0.72)" : "rgba(255, 255, 255, 0.65)"
		);
		root.style.setProperty(
			"--bloom-border",
			isLight ? "rgba(0, 0, 0, 0.12)" : "rgba(255, 255, 255, 0.12)"
		);
		root.style.setProperty(
			"--bloom-group-bg",
			isLight ? "rgba(0, 0, 0, 0.04)" : "rgba(255, 255, 255, 0.04)"
		);
		setAccent(root, customColor);
		root.style.setProperty(
			"--bloom-scrollbar-thumb",
			isLight ? "rgba(0, 0, 0, 0.15)" : "rgba(255, 255, 255, 0.15)"
		);
		root.classList.add("theme-custom");
		root.classList.remove("theme-light", "theme-dark", "theme-adaptive");
		if (isLight) {
			root.classList.add("light-mode");
			root.classList.remove("dark-mode");
		} else {
			root.classList.add("dark-mode");
			root.classList.remove("light-mode");
		}
	} else if (mode === "adaptive") {
		try {
			const accentHex = await invoke<string>("get_system_accent_color");
			if (revision !== themeRevision) return;
			const hsl = hexToHsl(accentHex);
			hsl.s = saturation * 100;
			hsl.l = brightness * 100;
			const finalBgColor = hslToHex(hsl.h, hsl.s, hsl.l);
			const isLight = brightness > 0.55;

			root.style.setProperty("--bloom-bg", hexToRgba(finalBgColor, op));
			root.style.setProperty("--bloom-bg-expanded", hexToRgba(finalBgColor, opExpanded));
			root.style.setProperty("--bloom-bg-solid", finalBgColor);
			root.style.setProperty("--bloom-text", isLight ? "#1c1c1e" : "#ffffff");
			root.style.setProperty(
				"--bloom-text-muted",
				isLight ? "rgba(28, 28, 30, 0.72)" : "rgba(255, 255, 255, 0.65)"
			);
			root.style.setProperty(
				"--bloom-border",
				isLight ? "rgba(0, 0, 0, 0.12)" : "rgba(255, 255, 255, 0.12)"
			);
			root.style.setProperty(
				"--bloom-group-bg",
				isLight ? "rgba(0, 0, 0, 0.04)" : "rgba(255, 255, 255, 0.04)"
			);
			setAccent(root, accentHex);
			root.style.setProperty(
				"--bloom-scrollbar-thumb",
				isLight ? "rgba(0, 0, 0, 0.15)" : "rgba(255, 255, 255, 0.15)"
			);
			root.classList.add("theme-adaptive");
			root.classList.remove("theme-light", "theme-dark", "theme-custom");
			if (isLight) {
				root.classList.add("light-mode");
				root.classList.remove("dark-mode");
			} else {
				root.classList.add("dark-mode");
				root.classList.remove("light-mode");
			}
		} catch (e) {
			if (revision !== themeRevision) return;
			console.error("Failed to apply adaptive theme:", e);
			applyTheme("dark", customColor, op, saturation, brightness, blur, animated);
		}
	} else {
		// default/dark
		root.style.setProperty("--bloom-bg", `rgba(0, 0, 0, ${op})`);
		root.style.setProperty("--bloom-bg-expanded", `rgba(0, 0, 0, ${opExpanded})`);
		root.style.setProperty("--bloom-bg-solid", "#000000");
		root.style.setProperty("--bloom-text", "#ffffff");
		root.style.setProperty("--bloom-text-muted", "rgba(255, 255, 255, 0.6)");
		root.style.setProperty("--bloom-border", "rgba(255, 255, 255, 0.1)");
		root.style.setProperty("--bloom-group-bg", "rgba(255, 255, 255, 0.04)");
		setAccent(root, "#007aff");
		root.style.setProperty("--bloom-scrollbar-thumb", "rgba(255, 255, 255, 0.1)");
		root.classList.add("dark-mode");
		root.classList.remove("light-mode");
		root.classList.add("theme-dark");
		root.classList.remove("theme-light", "theme-custom", "theme-adaptive");
	}
}

const THEME_DEFAULTS: Record<string, string> = {
	"bloom-theme-mode": "dark",
	"bloom-theme-color": "#007aff",
	"bloom-theme-opacity": "0.8",
	"bloom-theme-saturation": "0.5",
	"bloom-theme-brightness": "0.15",
	"bloom-theme-blur": "20",
	"bloom-theme-animated": "off"
};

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
	// Memory first: painting must not depend on a cache write having succeeded
	// (e.g. localStorage quota).
	const saved = getBootSettings();
	const values = Object.fromEntries(
		Object.entries(THEME_DEFAULTS).map(([key, fallback]) => [
			key,
			String(saved?.[key] ?? localStorage.getItem(key) ?? fallback)
		])
	);
	let disposed = false;
	const applyCurrentTheme = () =>
		applyTheme(
			values["bloom-theme-mode"],
			values["bloom-theme-color"],
			parseFloat(values["bloom-theme-opacity"]),
			parseFloat(values["bloom-theme-saturation"]),
			parseFloat(values["bloom-theme-brightness"]),
			parseBlur(values["bloom-theme-blur"]),
			parseAnimated(values["bloom-theme-animated"])
		);

	applyCurrentTheme();
	// The backend tells only after persisting. Never paint an optimistic
	// control value or read the previous mirror while its promise resolves.
	const stops = Object.entries(THEME_DEFAULTS).map(([key, fallback]) =>
		subscribeSetting(key, (value) => {
			values[key] = String(value ?? fallback);
			applyCurrentTheme();
		})
	);
	const accentPromise = listen<string>("system-accent-changed", () => {
		if (!disposed && values["bloom-theme-mode"] === "adaptive") applyCurrentTheme();
	});

	const onWindowsMode = () => {
		if (values["bloom-theme-mode"] === "system") applyCurrentTheme();
	};
	LIGHT_WINDOWS.addEventListener?.("change", onWindowsMode);

	return () => {
		disposed = true;
		LIGHT_WINDOWS.removeEventListener?.("change", onWindowsMode);
		stops.forEach((stop) => stop());
		accentPromise.then((f) => f());
	};
}
