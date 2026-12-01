export type DockIconStyle = "system" | "mono";

export function parseIconStyle(raw: string | null): DockIconStyle {
	return raw === "mono" ? "mono" : "system";
}
