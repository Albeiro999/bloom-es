import { invoke } from "@tauri-apps/api/core";

export interface UpdateCheckResult {
	available: boolean;
	version?: string;
	date?: string;
	body?: string;
}

/** A newer Bloom Plus release found on GitHub. */
export interface NewRelease {
	version: string;
	url: string;
	notes: string;
}

export const REPO_URL = "https://github.com/Albeiro999/bloom-es";
export const RELEASES_URL = `${REPO_URL}/releases`;
const RELEASES_API = "https://api.github.com/repos/Albeiro999/bloom-es/releases?per_page=15";
const FETCH_TIMEOUT_MS = 8000;
const NOTES_LIMIT = 1500;

/**
 * "v4.1.0" and the older "v3.10.2-plus.24" give their version; "-es." (the
 * classic build) and anything else give null, so only Plus releases count.
 */
export function releaseVersion(tag: string): string | null {
	const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-plus\.\d+)?$/.exec(tag.trim());
	return match ? `${match[1]}.${match[2]}.${match[3]}` : null;
}

/** Negative, zero or positive, comparing numbers part by part (3.10.0 > 3.9.9). */
export function compareVersions(a: string, b: string): number {
	const pa = a.split(".").map((part) => parseInt(part, 10) || 0);
	const pb = b.split(".").map((part) => parseInt(part, 10) || 0);
	for (let i = 0; i < 3; i++) {
		const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (diff !== 0) return diff;
	}
	return 0;
}

/** Whether What's new has something to tell to who last saw it in `seen`: a 4.0.1 only mends the 4.0. */
export function hasNews(seen: string | null, version: string): boolean {
	const series = (of: string) => of.split(".", 2).join(".");
	return series(seen ?? "") !== series(version);
}

/** Picks the highest Plus release newer than `current`. Drafts and tests are ignored. */
export function pickNewerRelease(releases: unknown, current: string): NewRelease | null {
	if (!Array.isArray(releases)) return null;
	let best: NewRelease | null = null;
	for (const raw of releases) {
		if (!raw || typeof raw !== "object") continue;
		const release = raw as Record<string, unknown>;
		if (release.draft === true || release.prerelease === true) continue;
		const version = typeof release.tag_name === "string" ? releaseVersion(release.tag_name) : null;
		const url = typeof release.html_url === "string" ? release.html_url : "";
		if (!version || !url.startsWith(`${RELEASES_URL}/`)) continue;
		if (compareVersions(version, current) <= 0) continue;
		if (best && compareVersions(version, best.version) <= 0) continue;
		const notes = typeof release.body === "string" ? release.body.trim().slice(0, NOTES_LIMIT) : "";
		best = { version, url, notes };
	}
	return best;
}

/**
 * The newest Bloom Plus after `current`, or null when this is the last one. The
 * request carries nothing about the user. Throws when GitHub did not answer.
 */
export async function findNewRelease(current: string): Promise<NewRelease | null> {
	const res = await fetch(RELEASES_API, {
		headers: { Accept: "application/vnd.github+json" },
		credentials: "omit",
		cache: "no-store",
		signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
	});
	if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
	return pickNewerRelease(await res.json(), current);
}

/**
 * Whether the signed updater can put `version`, or a later one, in by itself. It
 * cannot in a build without its key: then the download from GitHub is the way.
 */
export async function canInstallDirectly(version: string): Promise<boolean> {
	try {
		const found = await invoke<UpdateCheckResult>("check_for_updates", { force: true });
		return !!found?.available && !!found.version && compareVersions(found.version, version) >= 0;
	} catch {
		return false;
	}
}
