import { beforeAll, describe, expect, test } from "bun:test";
import type { AppInfo } from "../src/dockApps";
import { setLocale, t } from "../src/i18n";
import { BASE_RATES } from "../src/search/currency";
import { loadEmoji, type Emoji } from "../src/search/emoji";
import { actionRows, buildRows, type Row, type SearchData } from "../src/search/results";
import { PANEL_IDS, PANELS } from "../src/search/sources";

let emoji: Emoji[];
beforeAll(async () => {
	setLocale("es");
	emoji = await loadEmoji();
});

const app = (name: string, extra: Partial<AppInfo> = {}): AppInfo => ({
	name,
	path: `C:\\${name}.exe`,
	icon: null,
	is_running: false,
	...extra
});
const brave = app("Brave", {
	is_running: true,
	hwnd: 1,
	all_hwnds: [
		[1, "Clima"],
		[2, "GitHub"]
	]
});
const file = {
	path: "C:\\Notas\\plan.txt",
	name: "plan.txt",
	folder: "C:\\Notas",
	is_dir: false,
	modified: 0
};
const rows = (query: string, extra: Partial<SearchData> = {}) =>
	buildRows({
		query,
		now: new Date(2026, 11, 25, 10, 0).getTime(),
		locale: "es-BO",
		hour12: false,
		history: {},
		programs: [brave, app("G Hub"), app("Spotify", { path: "Spotify.Music_x!App" })],
		pinned: [],
		actions: [],
		pages: [],
		files: [],
		engine: "google",
		rates: BASE_RATES,
		panels: PANEL_IDS.map((id) => ({
			id,
			label: t(`searchPro.panel.${id}`),
			detail: t("searchPro.panelOf"),
			words: PANELS[id].words
		})),
		...extra
	});
const kinds = (row: Row) => actionRows(row).map(({ action }) => action.kind);

describe("what can be done with a result", () => {
	test("a program", () => {
		const [open, closed, store] = [rows("brave")[0], rows("g hub")[0], rows("spotify")[0]];
		expect(kinds(open)).toEqual(["program", "newWindow", "admin", "reveal", "copy", "end"]);
		expect(actionRows(open).at(-1)).toMatchObject({
			id: `${open.id}/end`,
			title: "Finalizar tarea",
			subtitle: "Brave",
			danger: true,
			action: { hwnds: [1, 2] }
		});
		expect(open.secondary?.kind).toBe("newWindow");
		expect(kinds(closed)).toEqual(["program", "admin", "reveal", "copy"]);
		expect(kinds(store)).toEqual(["program"]);
	});
	test("a window, a file and what has none", () => {
		expect(kinds(rows("github")[0])).toEqual(["window", "closeWindow", ...Array(4).fill("snap")]);
		const found = rows("plan", { files: [file] }).find(({ id }) => id.startsWith("file:"))!;
		expect(kinds(found)).toEqual(["file", "reveal", "copy", "copy"]);
		expect(found.secondary?.kind).toBe("reveal");
		expect(actionRows(rows("nada de esto")[0])).toEqual([]);
		// Tab goes on writing the result of a sum, to keep adding.
		expect(rows("2+2")[0].actions).toBeUndefined();
	});
	test("every one has its own id", () => {
		for (const row of [
			rows("brave")[0],
			rows("#ff6600")[0],
			rows("0xff")[0],
			rows(":pulgar", { emoji })[0]
		]) {
			const ids = actionRows(row).map(({ id }) => id);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});
});

describe("the new answers in the list", () => {
	test("a color and a currency", () => {
		expect(rows("#ff6600")[0]).toMatchObject({ about: "color", swatch: "#ff6600", verb: "Copiar" });
		const [money] = rows("100 usd a eur");
		expect(money).toMatchObject({
			about: "currency",
			title: "93,58 EUR",
			action: { text: "93,58" }
		});
		expect(money.subtitle).toContain("2026");
		expect(kinds(money)).toEqual(["copy", "copy", "rates"]);
	});
	test("units, sums and timers are still what they were", () => {
		expect(rows("10 lb a kg")[0].title).toBe("4,5359 kg");
		expect(rows("10 min")[0].action.kind).toBe("timer");
		expect(rows("15% de 200")[0].title).toBe("30");
	});
});

test("emoji: only them, with their tones", () => {
	const [thumb] = rows(":pulgar arriba", { emoji, tone: 2 });
	expect(thumb).toMatchObject({ glyph: "👍🏼", action: { kind: "paste", text: "👍🏼", emoji: "👍" } });
	expect(
		actionRows(thumb).filter(({ action }) => action.kind === "paste" && action.tone !== undefined)
	).toHaveLength(6);
	const shrug = rows(":shrug", { emoji }).find(({ title }) => title.includes("ツ"))!;
	expect(shrug.glyph).toBeUndefined();
	// Not loaded yet: nothing strong, so Enter waits.
	expect(rows(":fuego").map(({ id, strong }) => [id, strong])).toEqual([["web", false]]);
});

test("snippets: found, saved and offered", () => {
	const snippets = [{ name: "firma", text: "Saludos,\nAna" }];
	expect(rows("sn firma", { snippets })[0]).toMatchObject({
		id: "snippet:firma",
		subtitle: "Saludos, Ana"
	});
	expect(rows("firma", { snippets })[0].id).toBe("snippet:firma");
	expect(kinds(rows("firma", { snippets })[0])).toEqual([
		"snippet",
		"snippet",
		"fill",
		"dropSnippet"
	]);
	expect(rows("sn dir = Calle 1")[0].action).toEqual({
		kind: "saveSnippet",
		snippet: { name: "dir", text: "Calle 1" }
	});
	expect(rows("sn dir")[0].action).toEqual({ kind: "fill", text: "sn dir = " });
});

describe("what was copied", () => {
	const clips = [
		{ text: "brave new world", at: 2 },
		{ text: "otra cosa", at: 1 }
	];
	test("under the programs, or alone with cb", () => {
		const list = rows("brave", { clips }).map(({ id }) => id);
		expect(list.indexOf("clip:brave new world")).toBeGreaterThan(list.indexOf(`app:${brave.path}`));
		expect(rows("cb otra", { clips })[0]).toMatchObject({
			action: { kind: "paste", text: "otra cosa" }
		});
	});
	test("never without typing part of it, nor with the history off", () => {
		for (const list of [rows("cb", { clips }), rows("o", { clips }), rows("brave")])
			expect(list.some(({ id }) => id.startsWith("clip:"))).toBe(false);
	});
});

test("shortcuts go first, but not before the program that is called so", () => {
	expect(rows("yt gatos")[0]).toMatchObject({
		title: "Buscar «gatos» en YouTube",
		action: { kind: "web" }
	});
	const [first, second] = rows("g hub");
	expect([first.title, second.id]).toEqual(["G Hub", "shortcut:g"]);
});

test("every panel opens by its name; one that is off is not offered", () => {
	for (const id of PANEL_IDS)
		expect(rows(t(`searchPro.panel.${id}`)).map(({ action }) => action)).toContainEqual({
			kind: "panel",
			id
		});
	expect(rows("clima", { panels: [] }).some(({ action }) => action.kind === "panel")).toBe(false);
});
