import type { AppInfo } from "./dockApps";

export interface DockGroup {
	id: string;
	name: string;
	/** `AppInfo.path` of each app. */
	apps: string[];
	/** A click unfolds it to choose one app. Groups from before this existed don't have
	 * it, and keep opening every app at once. */
	folder?: boolean;
	/** Pinned icons that were dragged in: they go back to the dock when they leave. */
	pins?: AppInfo[];
}

export const MAX_GROUP_APPS = 40;

export function parseGroups(raw: string | null): DockGroup[] {
	if (!raw) return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	const seen = new Set<string>();
	const groups: DockGroup[] = [];
	for (const item of parsed) {
		if (!item || typeof item !== "object") continue;
		const { id, name, apps, folder, pins } = item as Record<string, unknown>;
		if (typeof id !== "string" || !id || seen.has(id)) continue;
		if (typeof name !== "string" || !name.trim()) continue;
		if (!Array.isArray(apps)) continue;
		const validApps = apps.filter((a): a is string => typeof a === "string").slice(0, MAX_GROUP_APPS);
		if (validApps.length === 0) continue;
		seen.add(id);
		const group: DockGroup = { id, name: name.trim(), apps: validApps };
		if (folder === true) group.folder = true;
		const validPins = (Array.isArray(pins) ? pins : []).filter(
			(pin): pin is AppInfo => typeof pin?.path === "string" && typeof pin.name === "string"
		);
		if (validPins.length > 0) group.pins = validPins;
		groups.push(group);
	}
	return groups;
}

export function serializeGroups(groups: DockGroup[]): string {
	return JSON.stringify(groups);
}

function rawArray(raw: string | null): unknown[] {
	if (!raw) return [];
	try {
		const parsed: unknown = JSON.parse(raw);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

/** Removes one group from the stored JSON without re-applying parseGroups' trimming. */
export function removeGroupRaw(raw: string | null, id: string): string {
	return JSON.stringify(
		rawArray(raw).filter((item) => !(item && typeof item === "object" && (item as { id?: unknown }).id === id))
	);
}

/** Appends a group to the stored JSON, leaving the other entries as they are. */
export function addGroupRaw(raw: string | null, group: DockGroup): string {
	return JSON.stringify([...rawArray(raw), group]);
}

/** Replaces the group with the same id in the stored JSON, leaving the other entries as they are. */
export function updateGroupRaw(raw: string | null, group: DockGroup): string {
	return JSON.stringify(
		rawArray(raw).map((item) =>
			item && typeof item === "object" && (item as { id?: unknown }).id === group.id ? group : item
		)
	);
}

const samePath = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The group with these apps, and the dragged pins that go back to the dock. */
export function withGroupApps(group: DockGroup, apps: string[]): { group: DockGroup; freed: AppInfo[] } {
	const stays = (pin: AppInfo) => apps.some((path) => samePath(path, pin.path));
	const { pins = [], ...rest } = group;
	const kept = pins.filter(stays);
	return {
		group: { ...rest, apps, ...(kept.length > 0 && { pins: kept }) },
		freed: pins.filter((pin) => !stays(pin))
	};
}

/** The group once these pinned icons are dropped on it, or null when they don't fit. */
export function addPins(group: DockGroup, added: AppInfo[]): DockGroup | null {
	const apps = [...group.apps];
	const pins = [...(group.pins ?? [])];
	for (const { name, path, executable } of added) {
		if (!apps.some((other) => samePath(other, path))) apps.push(path);
		if (!pins.some((pin) => samePath(pin.path, path))) {
			pins.push({ name, path, executable, icon: null, is_running: false });
		}
	}
	return apps.length > MAX_GROUP_APPS ? null : { ...group, apps, pins };
}

/**
 * What a pinned icon dragged to `x` does, given where every icon rests: over the
 * middle of another one it would join it (`onto`); past that middle it takes its
 * place (`to`).
 */
export function pinDrag(
	boxes: { left: number; width: number }[],
	from: number,
	x: number
): { to: number; onto: number | null } {
	let to = from;
	let onto: number | null = null;
	boxes.forEach(({ left, width }, i) => {
		if (i === from) return;
		const at = (x - left) / width;
		if (at >= 0.25 && at <= 0.75) onto = i;
		else if (i > from && at > 0.75) to = Math.max(to, i);
		else if (i < from && at < 0.25) to = Math.min(to, i);
	});
	return { to, onto };
}

/** Opens every app in order; returns the paths that failed to open. */
export async function openGroupApps(
	apps: string[],
	open: (path: string) => Promise<unknown>
): Promise<string[]> {
	const results = await Promise.allSettled(apps.map((path) => open(path)));
	return apps.filter((_, i) => results[i].status === "rejected");
}
