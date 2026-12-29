/** The names a setting keeps as a JSON list; none if it is not one. */
export function parseNames(raw: string | null): string[] {
	try {
		const list: unknown = JSON.parse(raw || "[]");
		return Array.isArray(list)
			? [...new Set(list.filter((name): name is string => typeof name === "string" && !!name))]
			: [];
	} catch {
		return [];
	}
}

/** "C:\OBS\obs64.exe", "OBS64.exe" and "obs64" are the same program: "obs64.exe". */
export function programName(text: string): string {
	const name = text.trim().replace(/^"|"$/g, "").split(/[\\/]/).pop()!.trim().toLowerCase();
	return !name || name.endsWith(".exe") ? name : `${name}.exe`;
}

/** The site of a private address, the only part of it that is shown. */
export function siteOf(address: string): string {
	try {
		// Only the browsers' own schemes have a host for URL.
		return new URL(address.replace(/^webcals?:/i, "https:")).host.replace(/^www\./, "");
	} catch {
		return "";
	}
}

/** What an app is called, from the key of its icon: its path, and in some its name after it. */
export function appOfKey(key: string): string {
	const [, path, name] = /^(.*?\.exe)(?::(.*))?$/i.exec(key) ?? [null, key, ""];
	return (
		name ||
		path
			.split(/[\\/]/)
			.pop()!
			.replace(/\.(?:exe|lnk)$/i, "")
	);
}
