import type { ComponentType } from "react";

export const LANDSCAPES = ["andes", "coast", "city", "desert", "forest", "plains"] as const;
export type Landscape = (typeof LANDSCAPES)[number];

export const LANDSCAPE_KEY = "bloom-weather-landscape";

export function parseLandscape(raw: unknown): Landscape {
	return LANDSCAPES.find((id) => id === raw) ?? "andes";
}

/** What is behind the forecast, from the horizon to what is at our feet. */
export interface LandscapeArt {
	Far: ComponentType;
	Mid: ComponentType;
	Near: ComponentType;
}

// Settings reads this list too: a drawing only comes with its import().
const LOADERS: Record<Landscape, () => Promise<LandscapeArt>> = {
	andes: () => import("./andes"),
	coast: () => import("./coast"),
	city: () => import("./city"),
	desert: () => import("./desert"),
	forest: () => import("./forest"),
	plains: () => import("./plains")
};

const ready = new Map<Landscape, LandscapeArt>();

/** The drawing, if it has already come. */
export const readyLandscape = (id: Landscape) => ready.get(id);

export async function loadLandscape(id: Landscape): Promise<LandscapeArt> {
	const art = ready.get(id) ?? (await LOADERS[id]());
	ready.set(id, art);
	return art;
}
