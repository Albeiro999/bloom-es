export type ProfileRule =
	| { kind: "time"; from: string; to: string }
	| { kind: "app"; exe: string };

export interface Profile {
	id: string;
	name: string;
	/** Captured settings; the backend applies them, the UI only carries them. */
	settings: Record<string, string>;
	pinned_apps: unknown[] | null;
	rules: ProfileRule[];
}

/** Id of the profile Bloom saves by itself with the settings from before any other. */
export const NORMAL_PROFILE_ID = "normal";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTime(text: string): boolean {
	return TIME.test(text);
}

function parseRule(item: unknown): ProfileRule | null {
	if (!item || typeof item !== "object") return null;
	const rule = item as Record<string, unknown>;
	if (rule.kind === "time" && typeof rule.from === "string" && typeof rule.to === "string") {
		return { kind: "time", from: rule.from, to: rule.to };
	}
	if (rule.kind === "app" && typeof rule.exe === "string") {
		return { kind: "app", exe: rule.exe };
	}
	return null;
}

export function parseProfiles(raw: string | null): Profile[] {
	if (!raw) return [];
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return [];
	}
	if (!Array.isArray(parsed)) return [];
	const seen = new Set<string>();
	const profiles: Profile[] = [];
	for (const item of parsed) {
		if (!item || typeof item !== "object") continue;
		const { id, name, settings, pinned_apps, rules } = item as Record<string, unknown>;
		if (typeof id !== "string" || !id || seen.has(id)) continue;
		if (typeof name !== "string" || !name.trim()) continue;
		seen.add(id);
		profiles.push({
			id,
			name: name.trim(),
			settings: settings && typeof settings === "object" ? (settings as Record<string, string>) : {},
			pinned_apps: Array.isArray(pinned_apps) ? pinned_apps : null,
			rules: Array.isArray(rules)
				? rules.map(parseRule).filter((r): r is ProfileRule => r !== null)
				: []
		});
	}
	return profiles;
}

export function serializeProfiles(profiles: Profile[]): string {
	return JSON.stringify(profiles);
}

export function addProfileRaw(raw: string | null, profile: Profile): string {
	return serializeProfiles([...parseProfiles(raw).filter((p) => p.id !== profile.id), profile]);
}

export function removeProfileRaw(raw: string | null, id: string): string {
	return serializeProfiles(parseProfiles(raw).filter((p) => p.id !== id));
}

export function setRulesRaw(raw: string | null, id: string, rules: ProfileRule[]): string {
	return serializeProfiles(parseProfiles(raw).map((p) => (p.id === id ? { ...p, rules } : p)));
}
