export type DockIconStyle = "system" | "mono" | "bloom";

export function parseIconStyle(raw: string | null): DockIconStyle {
	return raw === "mono" || raw === "bloom" ? raw : "system";
}

/** Material of the Bloom style: petals in each program's colors, or neutral
 * petals with the symbol in color (silver has no color at all). */
export type BloomIconTone = "color" | "porcelain" | "night" | "silver";

export function parseIconTone(raw: string | null): BloomIconTone {
	return raw === "porcelain" || raw === "night" || raw === "silver" ? raw : "color";
}
