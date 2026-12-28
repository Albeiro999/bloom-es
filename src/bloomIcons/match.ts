import { ai } from "./apps/ai";
import { chat } from "./apps/chat";
import { code } from "./apps/code";
import { design } from "./apps/design";
import { games } from "./apps/games";
import { media } from "./apps/media";
import { office } from "./apps/office";
import { system } from "./apps/system";
import { tools } from "./apps/tools";
import { web } from "./apps/web";
import {
	PETAL_COLORS,
	REAL_ICON,
	programKey,
	words,
	type FlowerChoice,
	type Flowers
} from "./flowers";
import { PETALS, type PetalShape } from "./petals";
import type { BloomApp } from "./types";

const DESKTOP_APPS = [
	...chat,
	...ai,
	...code,
	...design,
	...office,
	...media,
	...games,
	...system,
	...tools
];
export const BLOOM_APPS: readonly BloomApp[] = [...web, ...DESKTOP_APPS];

/** The catalog in the order the flower picker shows it. */
export const BLOOM_GROUPS = { web, chat, ai, media, games, office, design, code, system, tools };

const readNames = () =>
	BLOOM_APPS.flatMap((app) =>
		app.names.map((name) => ({
			app,
			length: name.length,
			whole: name.startsWith("="),
			text: words(name)
		}))
	);
/** The catalog's names ready to compare, once there is a program to look for. */
let known: ReturnType<typeof readNames> | undefined;

export { programKey };

function fileStem(path: string): string {
	return (path.split(/[\\/]/).pop() ?? "").replace(/\.(?:exe|lnk|bat|cmd|appref-ms)$/i, "");
}

/** What a Bloom icon shows: a program of the catalog, or a look of its own
 * (initial and flower) for any other one. */
export type BloomLook =
	| { app: BloomApp }
	/** `colors` only when chosen by hand; otherwise they come from the real icon. */
	| { app: null; letter: string; petals: PetalShape; colors?: string[] };

/** The longest name of the catalog found in the program's name, so "YouTube
 * Music" is not taken for YouTube. */
function byName(name: string): BloomApp | null {
	const text = words(name);
	let best: BloomApp | null = null;
	let length = 0;
	for (const one of (known ??= readNames())) {
		if (one.length > length && (one.whole ? text === one.text : text.includes(one.text))) {
			best = one.app;
			length = one.length;
		}
	}
	return best;
}

/** Browsers are left out: web apps run from the browser's file, and must not all
 * look like the browser. */
function byFile(path: string): BloomApp | null {
	const stem = fileStem(path).toLowerCase();
	return (
		DESKTOP_APPS.find(
			(app) =>
				app.exe?.includes(stem) || app.names.some((name) => name.replace(/[ =]/g, "") === stem)
		) ?? null
	);
}

/** The flower of a program outside the catalog. */
function ownLook(name: string, path?: string | null): BloomLook {
	const text = words(name).trim() || words(fileStem(path ?? "")).trim();
	const shapes = Object.keys(PETALS) as PetalShape[];
	let hash = 0;
	for (const char of text) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
	return {
		app: null,
		letter: ([...text][0] ?? "?").toUpperCase(),
		petals: shapes[hash % shapes.length]
	};
}

function chosenLook(
	name: string,
	path: string | null | undefined,
	choice: FlowerChoice
): BloomLook {
	const symbol = BLOOM_APPS.find((app) => app.id === choice.symbol);
	const look =
		choice.symbol === REAL_ICON
			? ownLook(name, path)
			: symbol
				? { app: symbol }
				: bloomLook(name, path);
	const petals = PETAL_COLORS[choice.color ?? ""];
	if (!petals) return look;
	return look.app
		? { app: { ...look.app, ...petals, sectors: false } }
		: { ...look, colors: petals.colors };
}

const NO_FLOWERS: Flowers = {};
const looks = new WeakMap<Flowers, Map<string, BloomLook>>();

/** A program's flower: the one chosen for it, the catalog's, or one of its own. The same
 * object every time, so what shows it is not drawn again. */
export function bloomLook(
	name: string,
	path?: string | null,
	flowers: Flowers = NO_FLOWERS
): BloomLook {
	let found = looks.get(flowers);
	if (!found) looks.set(flowers, (found = new Map()));
	const key = `${name}\n${path ?? ""}`;
	let look = found.get(key);
	if (!look) found.set(key, (look = findLook(name, path, flowers)));
	return look;
}

function findLook(name: string, path: string | null | undefined, flowers: Flowers): BloomLook {
	const choice = flowers[programKey(name)];
	if (choice) return chosenLook(name, path, choice);
	// Named like the Settings of Windows, in whichever language.
	if (path === "bloom-settings") return bloomLookOf(path);
	const app = byName(name) ?? (path ? byFile(path) : null);
	return app ? { app } : ownLook(name, path);
}

/** Symbols whose names have a word starting with each word of the query. */
export function findFlowers(query: string): BloomApp[] {
	const wanted = programKey(query).split(" ").filter(Boolean);
	return BLOOM_APPS.filter((app) => {
		const known = app.names.flatMap((name) => programKey(name).split(" "));
		return wanted.every((word) => known.some((part) => part.startsWith(word)));
	});
}

const own = new Map<string, BloomLook>();

/** Fixed icons of the Dock's own items (folders, drives, Recycle Bin…). */
export function bloomLookOf(id: string): BloomLook {
	let look = own.get(id);
	if (!look) own.set(id, (look = { app: BLOOM_APPS.find((app) => app.id === id)! }));
	return look;
}
