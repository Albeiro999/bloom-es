export type DockIconStyle = "system" | "mono" | "bloom";

export function parseIconStyle(raw: string | null): DockIconStyle {
	return raw === "mono" || raw === "bloom" ? raw : "system";
}
