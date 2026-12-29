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

/**
 * Id of the copy a profile is tried with. Its rule names a program that does not
 * exist, so Bloom goes back to Normal by itself some seconds later, and a copy
 * left behind never comes back.
 */
export const TRIAL_PROFILE_ID = "trial";
export const TRIAL_RULES: ProfileRule[] = [{ kind: "app", exe: "bloom-trial" }];

/** The profile in effect when it is one the user made. */
export const ownProfile = (active: string) =>
	active && active !== NORMAL_PROFILE_ID && active !== TRIAL_PROFILE_ID ? active : null;

/** What never travels in a profile: as `is_profile_key` in profiles.rs. */
const EXCLUDED = new Set([
	"bloom-notes-text",
	"bloom-reminders",
	"bloom-first-run",
	"bloom-app-version",
	"bloom-whats-new-seen",
	"bloom-language",
	"bloom-auto-update",
	"bloom-focus-mode",
	"bloom-notch-last-panel",
	"bloom-timer-last-duration",
	"bloom-shelf-items",
	"bloom-shelf-persist",
	"bloom-notch-clipboard-enabled",
	"bloom-clipboard-persist",
	"bloom-clipboard-images",
	"bloom-device-looks",
	"bloom-weather-city",
	"bloom-weather-lat",
	"bloom-weather-lon",
	"bloom-weather-ip-allowed",
	"bloom-search-snippets",
	"bloom-search-extra-roots",
	"bloom-privacy-ignored",
	"bloom-search-translate",
	"bloom-search-translate-url",
	"bloom-desktop-widgets",
	"bloom-agent-interactive",
	"bloom-open-api-enabled",
	"bloom-scripts-enabled"
]);

export const isProfileKey = (key: string) =>
	key.startsWith("bloom-") &&
	!/^bloom-(?:profile|announcement|weather-cached|settings-)|-history$/.test(key) &&
	!EXCLUDED.has(key);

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

/** The profile with those settings changed; null takes one out. */
export function patchProfileRaw(
	raw: string | null,
	id: string,
	changes: Record<string, string | null>
): string {
	return serializeProfiles(
		parseProfiles(raw).map((profile) => {
			if (profile.id !== id) return profile;
			const settings = { ...profile.settings };
			for (const [key, value] of Object.entries(changes)) {
				if (!isProfileKey(key)) continue;
				if (value === null) delete settings[key];
				else settings[key] = value;
			}
			return { ...profile, settings };
		})
	);
}

/**
 * What has to be saved for `target` to be in effect, as `plan_changes` in
 * profiles.rs: what other profiles set and it does not, takes Normal's value.
 */
export function profileChanges(
	profiles: Profile[],
	target: Profile,
	current: (key: string) => string | null
): Record<string, string | null> {
	const normal = profiles.find(({ id }) => id === NORMAL_PROFILE_ID);
	const wanted: Record<string, string | null> = {};
	if (normal) {
		for (const { settings } of profiles.filter((profile) => profile !== normal)) {
			for (const key of Object.keys(settings)) wanted[key] = normal.settings[key] ?? null;
		}
	}
	Object.assign(wanted, target.settings);
	return Object.fromEntries(
		Object.entries(wanted).filter(([key, value]) => isProfileKey(key) && current(key) !== value)
	);
}

/** The tab of Settings each key is changed in. */
function areaOf(key: string): "appearance" | "dock" | "notch" | "overlays" | "general" {
	if (/^bloom-(?:theme|corners|edge-shine|scale)/.test(key)) return "appearance";
	if (/^bloom-(?:dock|start-icon)/.test(key)) return "dock";
	if (/^bloom-(?:volume|brightness|overlay)/.test(key)) return "overlays";
	return /^bloom-(?:notch|status|media|music|lyrics|visualizer|notice|weather|control|agent|captures|privacy|temp|day)/.test(
		key
	)
		? "notch"
		: "general";
}

/** How many settings a profile has different from `base`, and where they are. */
export function profileDiff(profile: Profile, base: (key: string) => string | null) {
	const keys = Object.entries(profile.settings)
		.filter(([key, value]) => isProfileKey(key) && base(key) !== value)
		.map(([key]) => key);
	return { count: keys.length, areas: [...new Set(keys.map(areaOf))] };
}
