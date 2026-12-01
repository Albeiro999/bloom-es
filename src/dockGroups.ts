export interface DockGroup {
	id: string;
	name: string;
	/** `AppInfo.path` of each app. */
	apps: string[];
}

export const MAX_GROUP_APPS = 12;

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
		const { id, name, apps } = item as Record<string, unknown>;
		if (typeof id !== "string" || !id || seen.has(id)) continue;
		if (typeof name !== "string" || !name.trim()) continue;
		if (!Array.isArray(apps)) continue;
		const validApps = apps.filter((a): a is string => typeof a === "string").slice(0, MAX_GROUP_APPS);
		if (validApps.length === 0) continue;
		seen.add(id);
		groups.push({ id, name: name.trim(), apps: validApps });
	}
	return groups;
}

export function serializeGroups(groups: DockGroup[]): string {
	return JSON.stringify(groups);
}

/** Opens every app in order; returns the paths that failed to open. */
export async function openGroupApps(
	apps: string[],
	open: (path: string) => Promise<unknown>
): Promise<string[]> {
	const results = await Promise.allSettled(apps.map((path) => open(path)));
	return apps.filter((_, i) => results[i].status === "rejected");
}
