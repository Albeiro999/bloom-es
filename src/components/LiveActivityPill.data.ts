import { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "../tauriEvent";

export type LiveActivityAction = { id: string; label: string };

export type LiveActivityItem = {
	id: string;
	source: "obs" | "steam" | "qbittorrent" | "agent" | "api";
	title: string;
	subtitle?: string;
	/** From 0 to 1. */
	progress?: number;
	state: "live" | "recording" | "downloading" | "waiting" | "done";
	accent?: string;
	actions?: LiveActivityAction[];
};

const SOURCES: readonly string[] = ["obs", "steam", "qbittorrent", "agent", "api"];
const STATES: readonly string[] = ["live", "recording", "downloading", "waiting", "done"];

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && !!value.trim();

function readActions(value: unknown): LiveActivityAction[] {
	if (!Array.isArray(value)) return [];
	const actions: LiveActivityAction[] = [];
	for (const one of value as unknown[]) {
		if (actions.length === 3) break;
		if (isObject(one) && isText(one.id) && isText(one.label))
			actions.push({ id: one.id, label: one.label.slice(0, 40) });
	}
	return actions;
}

/** What the backend sends, keeping only what is understood. Rust writes null for absent. */
export function readActivities(payload: unknown): LiveActivityItem[] {
	if (!Array.isArray(payload)) return [];
	const items: LiveActivityItem[] = [];
	const seen = new Set<string>();
	for (const one of payload as unknown[]) {
		if (items.length === 12) break;
		if (!isObject(one)) continue;
		const { id, source, title, subtitle, progress, state, accent } = one;
		if (!isText(id) || !isText(title) || seen.has(id)) continue;
		if (typeof source !== "string" || !SOURCES.includes(source)) continue;
		if (typeof state !== "string" || !STATES.includes(state)) continue;
		seen.add(id);
		const item: LiveActivityItem = {
			id,
			source: source as LiveActivityItem["source"],
			title: title.slice(0, 120),
			state: state as LiveActivityItem["state"]
		};
		if (isText(subtitle)) item.subtitle = subtitle.slice(0, 200);
		if (typeof progress === "number" && Number.isFinite(progress))
			item.progress = Math.min(1, Math.max(0, progress));
		if (typeof accent === "string" && /^#[0-9a-f]{6}$/i.test(accent)) item.accent = accent;
		const actions = readActions(one.actions);
		if (actions.length) item.actions = actions;
		items.push(item);
	}
	return items;
}

const RANK: Record<LiveActivityItem["state"], number> = {
	recording: 1,
	live: 2,
	downloading: 3,
	// With something to answer it goes first; without, there is nothing to do yet.
	waiting: 4,
	done: 5
};
const rank = (item: LiveActivityItem) =>
	item.state === "waiting" && item.actions?.length ? 0 : RANK[item.state];

export function sortActivities(items: readonly LiveActivityItem[]): LiveActivityItem[] {
	return [...items].sort((a, b) => rank(a) - rank(b));
}

type Lists = { main: LiveActivityItem[]; api: LiveActivityItem[] };
const EMPTY: Lists = { main: [], api: [] };

export function useLiveActivities(enabled = true): {
	items: LiveActivityItem[];
	respond: (id: string, actionId: string) => Promise<void>;
} {
	const [lists, setLists] = useState<Lists>(EMPTY);
	useEffect(() => {
		if (!enabled) return;
		let disposed = false;
		let mainSeen = false;
		let api: LiveActivityItem[] = [];
		const listening = [
			listen<unknown>("live-activities-update", ({ payload }) => {
				if (disposed) return;
				mainSeen = true;
				const main = readActivities(payload);
				setLists((old) => ({ ...old, main }));
			}),
			listen<unknown>("open-api-activities", ({ payload }) => {
				if (disposed) return;
				const next = readActivities(payload);
				api = next;
				setLists((old) => ({ ...old, api: next }));
			})
		];
		// Asked once listening, so that nothing falls between the two.
		void Promise.all(listening)
			.then(() => invoke<unknown>("get_live_activities"))
			.then((payload) => {
				if (disposed || mainSeen) return;
				const main = readActivities(payload).filter(
					(item) => !api.some((other) => other.id === item.id)
				);
				setLists((old) => ({ ...old, main }));
			})
			.catch((error) => console.warn("Could not read the live activities:", error));
		return () => {
			disposed = true;
			for (const one of listening) void one.then((fn) => fn()).catch(() => {});
			setLists(EMPTY);
		};
	}, [enabled]);
	const items = useMemo(() => {
		if (!enabled) return [];
		const { main, api } = lists;
		return sortActivities([
			...main,
			...api.filter((item) => !main.some((other) => other.id === item.id))
		]);
	}, [enabled, lists]);
	const respond = useCallback(async (id: string, actionId: string) => {
		await invoke("respond_live_activity_action", { id, actionId });
	}, []);
	return { items, respond };
}
