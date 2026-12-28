import { expect, test } from "bun:test";
import { findShortcut, parseShortcuts, type WebShortcut } from "../src/search/webShortcuts";

const own: WebShortcut[] = [
	{ word: "mapa", name: "Mapa", url: "https://maps.example/?q=%s" },
	{ word: "trabajo", name: "Trabajo", url: "D:\\Trabajo" },
	{ word: "yt", name: "Mi YouTube", url: "https://yt.example/%s" }
];
const target = (query: string, list: WebShortcut[] = []) =>
	findShortcut(query, list, "es-BO")?.target;

test("the ones of Bloom", () => {
	expect(target("yt gatos y perros")).toBe(
		"https://www.youtube.com/results?search_query=gatos%20y%20perros"
	);
	expect(target("gh bloom")).toBe("https://github.com/search?q=bloom");
	expect(target("W bolivia")).toBe("https://es.wikipedia.org/w/index.php?search=bolivia");
	expect(target("g a&b=c")).toBe("https://www.google.com/search?q=a%26b%3Dc");
	expect(target("r windows")).toBe("https://www.reddit.com/search/?q=windows");
	expect(target("g $& %s")).toBe("https://www.google.com/search?q=%24%26%20%25s");
});
test("only with something after, so they hide no program", () => {
	for (const query of ["yt", "g", "ytgatos", "word informe", ""])
		expect(target(query)).toBeUndefined();
});
test("one's own: before the ones of Bloom, and alone when they need nothing more", () => {
	expect(target("mapa calle 1", own)).toBe("https://maps.example/?q=calle%201");
	expect(target("yt gatos", own)).toBe("https://yt.example/gatos");
	expect(findShortcut("trabajo", own, "es")).toMatchObject({ target: "D:\\Trabajo", web: false });
	expect(target("trabajo hoy", own)).toBeUndefined();
});
test("never a command, nor an address that is not secure", () => {
	const urls = [
		"http://a.com/%s",
		"javascript:alert(1)",
		"file:///c:/x",
		"ms-settings:about",
		"cmd /c del",
		"C:\\x.exe",
		"C:\\x.BAT",
		"C:\\x.exe ",
		"C:\\x.lnk",
		"C:\\x.exe.",
		"\\\\server\\share",
		"C:\\a:b",
		"https://",
		"https://a.com/ x"
	];
	expect(
		parseShortcuts(JSON.stringify(urls.map((url) => ({ word: "x", name: "X", url }))))
	).toEqual([]);
	expect(
		parseShortcuts(JSON.stringify([...own, null, 3, { word: "a b", name: "", url: own[0].url }]))
	).toEqual(own);
	for (const raw of [null, "{", "{}"]) expect(parseShortcuts(raw)).toEqual([]);
});
