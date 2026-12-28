import { describe, expect, test } from "bun:test";
import { habit, match, matchScore, remember } from "../src/search/rank";

const apps = [
	"Visual Studio Code",
	"Configuración",
	"Google Chrome",
	"Discord",
	"Bloc de notas",
	"Steam"
];
const find = (query: string, history = {}) => {
	const score = (app: string) =>
		matchScore(query, app) && matchScore(query, app) + habit(history, app, 0);
	return apps.filter(score).sort((a, b) => score(b) - score(a));
};

describe("matching", () => {
	test("ignores accents and capitals", () => {
		expect(find("configuracion")).toEqual(["Configuración"]);
		expect(find("CONFÍ")).toEqual(["Configuración"]);
	});
	test("finds by word, initials, words in any order and loose letters", () => {
		expect(find("code")).toEqual(["Visual Studio Code"]);
		expect(find("vsc")).toEqual(["Visual Studio Code"]);
		expect(find("notas bloc")).toEqual(["Bloc de notas"]);
		expect(find("dscrd")).toEqual(["Discord"]);
		expect(find("zzz")).toEqual([]);
		expect(find("(")).toEqual([]);
		expect(matchScore("флр", "Файлер")).toBe(0.3);
		expect(matchScore("(((", "a (((b")).toBeGreaterThan(0);
	});
	test("lights each letter once", () => {
		expect(match("centro c", "Botones del Centro de control").ranges).toEqual([[12, 18]]);
		expect(match("code vis", "Visual Studio Code").ranges).toEqual([
			[0, 3],
			[14, 18]
		]);
	});
	test("better matches score higher", () => {
		expect(matchScore("steam", "Steam")).toBeGreaterThan(matchScore("ste", "Steam"));
		expect(matchScore("ste", "Steam")).toBeGreaterThan(matchScore("tea", "Steam"));
		expect(matchScore("", "Steam")).toBe(0);
	});
});

describe("other languages", () => {
	test("finds a part of a word written without spaces", () => {
		expect(matchScore("信", "微信")).toBeGreaterThan(0.5);
		expect(matchScore("톡", "카카오톡")).toBeGreaterThan(0.5);
		expect(matchScore("가", "카카오톡")).toBe(0);
		expect(matchScore("lodz", "Łódź")).toBe(1);
	});
});

describe("habit", () => {
	test("breaks ties and fades with time", () => {
		const history = remember(remember({}, "Steam", 0), "Steam", 0);
		expect(find("s", history)[0]).toBe("Steam");
		expect(habit(history, "Steam", 0)).toBeGreaterThan(habit(history, "Steam", 90 * 86_400_000));
		expect(habit(history, "otro", 0)).toBe(0);
	});
	test("keeps a bounded history", () => {
		let history = {};
		for (let i = 0; i < 230; i++) history = remember(history, `app${i}`, i);
		expect(Object.keys(history).length).toBe(200);
		expect("app229" in history && !("app0" in history)).toBe(true);
	});
});
