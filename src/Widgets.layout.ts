// What rests on the desktop (C-88) and where. The backend makes the window when there is
// something to show and closes it when there is not (desktop_widgets.rs).
import { invoke } from "@tauri-apps/api/core";
import { isCardId } from "./bloomCardSchema";
import { setSettingValue } from "./hooks/useSettingStore";

export const WIDGETS_KEY = "bloom-desktop-widgets";

export const PANEL_WIDGETS = ["weather", "calendar", "notes", "system"] as const;
export type WidgetKind = (typeof PANEL_WIDGETS)[number] | "card";

export interface DesktopWidgetPlacement {
	id: string;
	kind: WidgetKind;
	/** CSS px from the corner of the window of the widgets. */
	x: number;
	y: number;
	width: number;
	height: number;
	card_id?: string;
}

/** As big as each panel is in the Island, with its row of 36 px above. */
export const WIDGET_SIZES: Record<WidgetKind, { width: number; height: number }> = {
	weather: { width: 380, height: 274 },
	calendar: { width: 264, height: 262 },
	notes: { width: 300, height: 220 },
	system: { width: 380, height: 236 },
	card: { width: 280, height: 220 }
};
export const MAX_WIDGETS = 12;
const GAP = 16;

const isPlace = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 100_000;

/** The ones that were kept, without repeats nor what this Bloom does not know. */
export function parseWidgets(raw: string | null): DesktopWidgetPlacement[] {
	let saved: unknown;
	try {
		saved = JSON.parse(raw ?? "[]");
	} catch {
		return [];
	}
	if (!Array.isArray(saved)) return [];
	const widgets = new Map<string, DesktopWidgetPlacement>();
	for (const one of saved as Partial<DesktopWidgetPlacement>[]) {
		if (!one || !isPlace(one.x) || !isPlace(one.y)) continue;
		const { kind, card_id } = one;
		// The backend only takes whole pixels.
		const [x, y] = [Math.round(one.x), Math.round(one.y)];
		// The size and the id come out of what it is: written by hand they could be anything.
		if (kind === "card" && isCardId(card_id)) {
			widgets.set(widgetId(kind, card_id), {
				...{ id: widgetId(kind, card_id), kind, x, y, card_id },
				...WIDGET_SIZES.card
			});
		} else if (kind && (PANEL_WIDGETS as readonly string[]).includes(kind)) {
			widgets.set(kind, { id: kind, kind, x, y, ...WIDGET_SIZES[kind] });
		}
	}
	return [...widgets.values()].slice(0, MAX_WIDGETS);
}

const widgetId = (kind: WidgetKind, cardId?: string) => (cardId ? `${kind}:${cardId}` : kind);

type Box = Pick<DesktopWidgetPlacement, "x" | "y" | "width" | "height">;

/** Whole pixels, with all of it in sight: the display may be another one now. */
export const keepInside = (
	{ x, y, width, height }: Box,
	room: { width: number; height: number }
) => ({
	x: Math.round(Math.max(0, Math.min(x, room.width - width))),
	y: Math.round(Math.max(0, Math.min(y, room.height - height)))
});

const touch = (a: Box, b: Box) =>
	a.x < b.x + b.width + GAP &&
	b.x < a.x + a.width + GAP &&
	a.y < b.y + b.height + GAP &&
	b.y < a.y + a.height + GAP;

/** With one more, in the first free place from the top right corner. The same list if it is
 * already there or no more fit. */
export function pinWidget(
	widgets: DesktopWidgetPlacement[],
	kind: WidgetKind,
	room: { width: number; height: number },
	cardId?: string
): DesktopWidgetPlacement[] {
	const id = widgetId(kind, cardId);
	if (widgets.length >= MAX_WIDGETS || widgets.some((one) => one.id === id)) return widgets;
	if (kind === "card" && !isCardId(cardId)) return widgets;
	const size = WIDGET_SIZES[kind];
	const free = () => {
		for (let x = room.width - size.width - GAP; x >= 0; x -= GAP)
			// Below the Island and above the Dock.
			for (let y = 3 * GAP; y + size.height <= room.height - 6 * GAP; y += GAP)
				if (!widgets.some((one) => touch(one, { x, y, ...size }))) return { x, y };
		return { x: GAP, y: 3 * GAP };
	};
	return [...widgets, { id, kind, ...free(), ...size, ...(cardId && { card_id: cardId }) }];
}

export const unpinWidget = (widgets: DesktopWidgetPlacement[], id: string) =>
	widgets.filter((one) => one.id !== id);

/** Keeps them, and has the window made, moved or closed. */
export async function saveWidgets(widgets: DesktopWidgetPlacement[]) {
	if (await setSettingValue(WIDGETS_KEY, JSON.stringify(widgets)))
		await invoke("sync_desktop_widgets", { widgets });
}
