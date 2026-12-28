import { afterEach, describe, expect, test } from "bun:test";
import {
	canInstallDirectly,
	compareVersions,
	findNewRelease,
	hasNews,
	pickNewerRelease,
	releaseVersion
} from "../src/updater";

const release = (tag: string, extra: Record<string, unknown> = {}) => ({
	tag_name: tag,
	html_url: `https://github.com/Albeiro999/bloom-es/releases/tag/${tag}`,
	body: `Notas de ${tag}`,
	draft: false,
	...extra
});

describe("releaseVersion", () => {
	test("reads new and old Plus tags, and ignores the classic build", () => {
		expect(releaseVersion("v4.1.0")).toBe("4.1.0");
		expect(releaseVersion("v3.10.2-plus.24")).toBe("3.10.2");
		expect(releaseVersion("v3.10.2-es.2")).toBeNull();
		expect(releaseVersion("latest")).toBeNull();
	});
});

describe("compareVersions", () => {
	test("compares numbers part by part, not as text", () => {
		expect(compareVersions("3.10.0", "3.9.9")).toBeGreaterThan(0);
		expect(compareVersions("4.0.0", "4.0.0")).toBe(0);
		expect(compareVersions("3.10.2", "3.11.0")).toBeLessThan(0);
	});
});

describe("pickNewerRelease", () => {
	test("returns the highest newer Plus release", () => {
		const found = pickNewerRelease(
			[release("v4.0.1"), release("v4.2.0"), release("v4.1.0")],
			"4.0.0"
		);
		expect(found?.version).toBe("4.2.0");
		expect(found?.url).toBe("https://github.com/Albeiro999/bloom-es/releases/tag/v4.2.0");
		expect(found?.notes).toBe("Notas de v4.2.0");
	});

	test("nothing newer gives null", () => {
		expect(pickNewerRelease([release("v4.0.0")], "4.0.0")).toBeNull();
		expect(pickNewerRelease([release("v3.10.2-plus.24")], "3.11.0")).toBeNull();
	});

	test("drafts, test versions, classic builds and foreign links are skipped", () => {
		const found = pickNewerRelease(
			[
				release("v9.0.0", { draft: true }),
				release("v8.5.0", { prerelease: true }),
				release("v3.10.2-es.9"),
				release("v8.0.0", { html_url: "https://example.com/v8" })
			],
			"4.0.0"
		);
		expect(found).toBeNull();
	});

	test("old Plus tags still count when they are newer", () => {
		const found = pickNewerRelease([release("v3.10.2-plus.25")], "3.10.1");
		expect(found?.version).toBe("3.10.2");
	});

	test("bad payloads give null", () => {
		expect(pickNewerRelease(null, "4.0.0")).toBeNull();
		expect(pickNewerRelease({ message: "rate limit" }, "4.0.0")).toBeNull();
		expect(pickNewerRelease([null, 3, "x"], "4.0.0")).toBeNull();
	});
});

describe("findNewRelease", () => {
	const realFetch = globalThis.fetch;
	afterEach(() => {
		globalThis.fetch = realFetch;
	});

	test("offline: an error, so that known news is kept", async () => {
		globalThis.fetch = (async () => {
			throw new TypeError("Failed to fetch");
		}) as unknown as typeof fetch;
		expect(findNewRelease("4.0.0")).rejects.toThrow();
	});

	test("rate limited (HTTP 403): an error too", async () => {
		globalThis.fetch = (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch;
		expect(findNewRelease("4.0.0")).rejects.toThrow("403");
	});

	test("finds a newer release and sends no user data", async () => {
		let seen: { url: string; init?: RequestInit } | null = null;
		globalThis.fetch = (async (url: string, init?: RequestInit) => {
			seen = { url: String(url), init };
			return new Response(JSON.stringify([release("v4.1.0")]), { status: 200 });
		}) as unknown as typeof fetch;
		const found = await findNewRelease("4.0.0");
		expect(found?.version).toBe("4.1.0");
		const sent = seen as { url: string; init?: RequestInit } | null;
		expect(sent?.url).toBe("https://api.github.com/repos/Albeiro999/bloom-es/releases?per_page=15");
		expect(sent?.init?.credentials).toBe("omit");
		expect(JSON.stringify(sent?.init?.headers ?? {})).not.toContain("Authorization");
	});
});

test("What's new opens once for each 4.x, not for its fixes", () => {
	expect(hasNews(null, "4.0.0")).toBe(true);
	expect(hasNews("3.10.2", "4.0.0")).toBe(true);
	expect(hasNews("4.0.0", "4.0.0")).toBe(false);
	expect(hasNews("4.0.0", "4.0.1")).toBe(false);
	expect(hasNews("4.0.1", "4.1.0")).toBe(true);
});

describe("canInstallDirectly", () => {
	const globals = globalThis as { window?: unknown };
	const before = globals.window;
	afterEach(() => {
		globals.window = before;
	});
	const backend = (invoke: () => Promise<unknown>) => {
		globals.window = { __TAURI_INTERNALS__: { invoke } };
	};

	test("only when the signed updater has that version or a later one", async () => {
		backend(async () => ({ available: true, version: "4.2.0" }));
		expect(await canInstallDirectly("4.2.0")).toBe(true);
		expect(await canInstallDirectly("4.1.0")).toBe(true);
		expect(await canInstallDirectly("4.3.0")).toBe(false);
		backend(async () => ({ available: false }));
		expect(await canInstallDirectly("4.2.0")).toBe(false);
	});
	test("and not when it fails", async () => {
		backend(async () => {
			throw new Error("no key");
		});
		expect(await canInstallDirectly("4.2.0")).toBe(false);
	});
});
