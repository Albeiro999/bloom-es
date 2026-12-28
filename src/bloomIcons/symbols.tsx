import { useEffect, useReducer, type ReactNode } from "react";
import type { BloomApp } from "./types";

/** The drawings of a group of the catalog, by the id of their program. */
export type Symbols = Record<string, ReactNode>;

/** They weigh ten times what the rest of the catalog does: each group comes when one of
 * its flowers is drawn. */
const FILES = {
	ai: () => import("./symbols/ai"),
	chat: () => import("./symbols/chat"),
	code: () => import("./symbols/code"),
	design: () => import("./symbols/design"),
	games: () => import("./symbols/games"),
	media: () => import("./symbols/media"),
	office: () => import("./symbols/office"),
	system: () => import("./symbols/system"),
	tools: () => import("./symbols/tools"),
	web: () => import("./symbols/web")
};
type Group = keyof typeof FILES;

const loaded: Partial<Record<Group, Symbols>> = {};
const load = async (group: Group) => (loaded[group] ??= (await FILES[group]()).symbols);

/** For who needs them drawn at once. */
export const loadAllSymbols = () => Promise.all((Object.keys(FILES) as Group[]).map(load));

function FlowerSymbol({ group, id }: { group: Group; id: string }) {
	const [, redraw] = useReducer((n: number) => n + 1, 0);
	useEffect(() => {
		if (loaded[group]) return;
		let current = true;
		load(group).then(() => current && redraw(), console.error);
		return () => {
			current = false;
		};
	}, [group]);
	return loaded[group]?.[id];
}

/** The programs of a group, each with its drawing. */
export const withSymbols = (group: Group, apps: Omit<BloomApp, "symbol">[]): BloomApp[] =>
	apps.map((app) => ({ ...app, symbol: <FlowerSymbol group={group} id={app.id} /> }));
