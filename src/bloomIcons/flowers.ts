import { useState } from "react";
import { useSettingsSync } from "../hooks/useSettingsSync";

/** "7-Zip (Árabe)" → " 7 zip arabe ", so names only match whole words. */
export const words = (text: string) =>
	` ${text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.split(/[^\p{L}\p{N}+#]+/u)
		.filter(Boolean)
		.join(" ")} `;

/** What a program is remembered by: its name, however it is written. */
export const programKey = (name: string) => words(name).trim();

/** What the user changed in a program's flower; what is missing stays automatic. */
export interface FlowerChoice {
	/** Id in the catalog, or REAL_ICON. */
	symbol?: string;
	/** Key of PETAL_COLORS. */
	color?: string;
}

/** Changed flowers by program (see programKey). */
export type Flowers = Record<string, FlowerChoice>;

export const FLOWERS_KEY = "bloom-dock-flowers";

/** The program's own icon in the middle of the flower instead of a symbol. */
export const REAL_ICON = "real";

/** Petal gradients to choose from, light to deep, with the symbol's color when
 * white would not read on them. */
export const PETAL_COLORS: Record<string, { colors: string[]; ink: string | undefined }> = {
	red: { colors: ["#ff8a78", "#dc2f2b"], ink: undefined },
	orange: { colors: ["#ffb35c", "#ea6a0b"], ink: undefined },
	yellow: { colors: ["#ffe27a", "#f3b20c"], ink: "#3d2b00" },
	green: { colors: ["#76dd90", "#1c9447"], ink: undefined },
	teal: { colors: ["#62ddd0", "#0b8f87"], ink: undefined },
	sky: { colors: ["#82cbff", "#2378d8"], ink: undefined },
	blue: { colors: ["#8099ff", "#3443cf"], ink: undefined },
	violet: { colors: ["#bb9dff", "#703adb"], ink: undefined },
	pink: { colors: ["#ffa0c9", "#db387b"], ink: undefined },
	graphite: { colors: ["#98a1b1", "#434a58"], ink: undefined },
	white: { colors: ["#ffffff", "#d3d8e0"], ink: "#23262e" }
};

export function parseFlowers(raw: unknown): Flowers {
	try {
		const value: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
		if (!value || typeof value !== "object" || Array.isArray(value)) return {};
		return Object.fromEntries(
			Object.entries(value).filter(([, choice]) => choice && typeof choice === "object")
		);
	} catch {
		return {};
	}
}

/** The flowers with that program's changed, or back to automatic without a choice. */
export function withFlower(flowers: Flowers, program: string, choice: FlowerChoice): Flowers {
	const { [program]: _, ...rest } = flowers;
	return choice.symbol || choice.color ? { ...rest, [program]: choice } : rest;
}

/** The flowers the user changed, kept in step with the other windows. */
export function useFlowers(): Flowers {
	const [flowers, setFlowers] = useState(() => parseFlowers(localStorage.getItem(FLOWERS_KEY)));
	useSettingsSync({
		[FLOWERS_KEY]: {
			set: (raw: unknown) => setFlowers(parseFlowers(raw)),
			defaultValue: "{}",
			raw: true
		}
	});
	return flowers;
}
