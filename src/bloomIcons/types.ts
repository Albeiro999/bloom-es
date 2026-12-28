import type { ReactNode } from "react";
import type { PetalShape } from "./petals";

/** One program of the catalog: its own flower, colors and symbol. */
export interface BloomApp {
	id: string;
	/** Names it goes by (no accents, lower case), matched as whole words. The
	 * longest match wins. With a leading "=" it must be the entire name ("=x"). */
	names: string[];
	/** Its program files (lower case, without ".exe") when they are not one of its names. */
	exe?: string[];
	petals: PetalShape;
	/** Petal gradient, light to deep (2 to 4 colors). */
	colors: string[];
	/** Paints one flat sector per color instead of a gradient (Chrome). */
	sectors?: boolean;
	/** Symbol color on the petals when white would not read (yellow petals). */
	ink?: string;
	/** Drawn in a 24×24 box with `var(--a)` (main) and `var(--b)` (soft). */
	symbol: ReactNode;
}
