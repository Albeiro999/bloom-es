export type DockIconStyle = "system" | "mono" | "bloom";

export function parseIconStyle(raw: string | null): DockIconStyle {
	return raw === "mono" || raw === "bloom" ? raw : "system";
}

/** How the Dock marks the program in front. */
export const ACTIVE_STYLES = ["line", "dot", "pill", "glow", "none"] as const;
export type DockActiveStyle = (typeof ACTIVE_STYLES)[number];

export function parseActiveStyle(raw: string | null): DockActiveStyle {
	return ACTIVE_STYLES.find((style) => style === raw) ?? "line";
}

/** Material of the Bloom style: petals in each program's colors, or neutral
 * petals with the symbol in color (silver has no color at all). */
export type BloomIconTone = "color" | "porcelain" | "night" | "silver";

export function parseIconTone(raw: string | null): BloomIconTone {
	return raw === "porcelain" || raw === "night" || raw === "silver" ? raw : "color";
}
