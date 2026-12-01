export type NotchGlow =
	| "album"
	| "accent"
	| "wallpaper"
	| "red"
	| "orange"
	| "pink"
	| "purple"
	| "blue"
	| "green"
	| "white"
	| "off";

const GLOW_MODES: readonly NotchGlow[] = [
	"album",
	"accent",
	"wallpaper",
	"red",
	"orange",
	"pink",
	"purple",
	"blue",
	"green",
	"white",
	"off"
];

// Island glow color. Anything unknown falls back to "album".
export function parseGlow(raw: string | null): NotchGlow {
	return GLOW_MODES.includes(raw as NotchGlow) ? (raw as NotchGlow) : "album";
}

const FIXED_COLORS: Partial<Record<NotchGlow, string>> = {
	red: "#ff3b30",
	orange: "#ff9500",
	pink: "#ff2d92",
	purple: "#af52de",
	blue: "#0a84ff",
	green: "#30d158",
	white: "#f5f5f7"
};

// CSS color for a flat glow, or null when there is none: "album" uses the
// artwork, "off" shows nothing, and accent/wallpaper are null until loaded.
export function glowColor(
	mode: NotchGlow,
	colors: { accent: string | null; wallpaper: string | null }
): string | null {
	if (mode === "accent") return colors.accent;
	if (mode === "wallpaper") return colors.wallpaper;
	return FIXED_COLORS[mode] ?? null;
}

// Glow opacity factor (0.35..1) from the visualizer bars (each 0..1).
export function reactiveIntensity(levels: number[]): number {
	if (levels.length === 0) return 0.35;
	const sum = levels.reduce((acc, v) => acc + (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0), 0);
	return 0.35 + 0.65 * (sum / levels.length);
}
