import { beforeAll, describe, expect, test } from "bun:test";
import type { AppInfo } from "../src/dockApps";
import { setLocale } from "../src/i18n";
import { QR_MAX_CHARS } from "../src/qr";
import {
	actionRows,
	buildRows,
	SNAP_PRESETS,
	type Row,
	type SearchData,
	type TopProcess
} from "../src/search/results";

beforeAll(() => setLocale("es"));

const brave: AppInfo = {
	name: "Brave",
	path: "C:\\Brave.exe",
	icon: null,
	is_running: true,
	hwnd: 7,
	all_hwnds: [[7, "GitHub"]]
};
const proc = (pid: number, name: string, critical = false): TopProcess => ({
	pid,
	name,
	exe: `C:\\Apps\\${name}.exe`,
	cpu_percent: 12,
	memory_mb: 340.4,
	critical
});
const rows = (query: string, extra: Partial<SearchData> = {}) =>
	buildRows({
		query,
		now: new Date(2026, 11, 25, 10, 0).getTime(),
		locale: "es-BO",
		hour12: false,
		history: {},
		programs: [brave],
		pinned: [],
		actions: [],
		pages: [],
		files: [],
		engine: "google",
		...extra
	});
const ids = (list: Row[]) => list.map(({ id }) => id);
const kinds = (row: Row) => actionRows(row).map(({ action }) => action.kind);

describe("processes", () => {
	const processes = [proc(3, "Brave"), proc(4, "csrss", true), proc(5, "Steam")];

	test("only processes, filtered, in the order they come", () => {
		for (const word of ["kill", "matar", "procesos", "process"])
			expect(ids(rows(word, { processes }))).toEqual(["proc:3", "proc:4", "proc:5"]);
		expect(ids(rows("kill brave", { processes }))).toEqual(["proc:3"]);
		expect(rows("kill", { processes })[0]).toMatchObject({
			action: { kind: "kill", pid: 3 },
			danger: true
		});
		expect(rows("kill", { processes })[0].subtitle).toContain("340 MB");
	});
	test("a critical one can't be ended", () => {
		const [row] = rows("kill csrss", { processes });
		expect(row.action).toEqual({ kind: "none" });
		expect(row.actions).toBeUndefined();
	});
	test("at most 12, and always a row", () => {
		const many = Array.from({ length: 20 }, (_, i) => proc(i + 1, `p${i}`));
		expect(rows("kill", { processes: many })).toHaveLength(12);
		expect(ids(rows("kill"))).toEqual(["proc-none"]);
		expect(ids(rows("kill zzz", { processes }))).toEqual(["proc-none"]);
	});
});

describe("favorites", () => {
	const mark = (url: string, title = "Manual") => ({ title, url, browser: "Brave", folder: "" });
	const found = (query: string, bookmarks: ReturnType<typeof mark>[]) =>
		ids(rows(query, { bookmarks })).filter((id) => id.startsWith("bookmark:"));

	test("only web addresses, once, at most 4", () => {
		const bad = [mark("javascript:alert(1)"), mark("file:///C:/a"), mark("manual")];
		expect(found("manual", bad)).toEqual([]);
		const same = mark("https://a.example/");
		expect(found("manual", [same, same])).toEqual(["bookmark:https://a.example/"]);
		const many = [1, 2, 3, 4, 5].map((i) => mark(`https://a.example/${i}`));
		expect(found("manual", many)).toHaveLength(4);
	});
	test("by domain, from 2 letters on", () => {
		const list = [mark("https://docs.google.com/x", "Plan")];
		expect(found("google", list)).toHaveLength(1);
		expect(found("g", list)).toEqual([]);
		const row = rows("google", { bookmarks: list }).find(({ id }) => id.startsWith("bookmark:"))!;
		expect(row.subtitle).toBe("docs.google.com · Brave");
		expect(kinds(row)).toEqual(["web", "copy", "qr"]);
	});
});

describe("snap", () => {
	test("on a window and on a program with one", () => {
		expect(kinds(rows("github")[0]).filter((kind) => kind === "snap")).toHaveLength(4);
		expect(kinds(rows("brave")[0]).filter((kind) => kind === "snap")).toHaveLength(4);
	});
	test("asks for the window and offers every place", () => {
		for (const word of ["snap", "ajustar", "acomodar git"]) {
			const list = rows(word);
			expect(ids(list)).toEqual(["snap:7"]);
			expect(actionRows(list[0])).toHaveLength(SNAP_PRESETS.length);
		}
		expect(ids(rows("snap zzz"))).toEqual(["snap-none"]);
	});
});

describe("QR", () => {
	test("first of all, within its limit", () => {
		expect(rows("qr 2+2")[0].action).toEqual({ kind: "qr", text: "2+2" });
		expect(ids(rows(`qr ${"a".repeat(QR_MAX_CHARS + 1)}`))).not.toContain("qr");
	});
	test("on sites and on what was copied", () => {
		const site = rows("github.com").find(({ id }) => id === "site")!;
		expect(kinds(site)).toContain("qr");
		const clip = (text: string) => rows("cb aa", { clips: [{ text }] as SearchData["clips"] })[0];
		expect(kinds(clip("aa"))).toContain("qr");
		expect(kinds(clip("a".repeat(QR_MAX_CHARS + 1)))).not.toContain("qr");
	});
});
