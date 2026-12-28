// The catalog of the program with its symbols already drawn, for flower.ts. It never
// reaches the browser: vite.config.ts runs it and serves what it exports, so the page
// goes without React.
import { renderToStaticMarkup } from "react-dom/server";
import { PETAL_COLORS } from "../src/bloomIcons/flowers";
import { BLOOM_APPS } from "../src/bloomIcons/match";
import { loadAllSymbols } from "../src/bloomIcons/symbols";
import type { BloomApp } from "../src/bloomIcons/types";
import { hueOf } from "./flower.colors";

await loadAllSymbols();

export type DrawnApp = BloomApp & { symbol: string };

/** Every program, in the order of the catalog. */
export const CATALOG: DrawnApp[] = BLOOM_APPS.map(({ exe: _, ...app }) => ({
	...app,
	symbol: renderToStaticMarkup(app.symbol)
}));

/** The place in the catalog of each flower of the garden, by colors. */
export const GARDEN: number[] = CATALOG.map((app, i) => ({ i, hue: hueOf({ app }) }))
	.sort((a, b) => a.hue - b.hue)
	.map(({ i }) => i);

/** The petals of the programs outside the catalog. */
export const PALETTES: string[][] = Object.values(PETAL_COLORS)
	.filter(({ ink }) => !ink)
	.map(({ colors }) => colors);
