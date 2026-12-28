import { describe, expect, test } from "bun:test";
import en from "../src/i18n/locales/en.json";
import es from "../src/i18n/locales/es.json";
import { ACTION_ICONS, PAGE_ICONS } from "../src/search/icons";
import { plain } from "../src/search/math";
import {
	ACTION_IDS,
	ACTION_WORDS,
	SETTINGS_PAGES,
	isSearchUrl,
	siteAddress,
	webSearch
} from "../src/search/sources";

const texts = [en.notch.search, es.notch.search];

describe("pages of Windows Settings", () => {
	test("no page twice, and each one opens somewhere else", () => {
		expect(new Set(SETTINGS_PAGES.map(({ id }) => id)).size).toBe(SETTINGS_PAGES.length);
		expect(new Set(SETTINGS_PAGES.map(({ page }) => page)).size).toBe(SETTINGS_PAGES.length);
	});
	test("each one has a name in both languages and an icon", () => {
		const ids = SETTINGS_PAGES.map(({ id }) => id).sort();
		for (const { pages } of texts) expect(Object.keys(pages).sort()).toEqual(ids);
		expect(Object.keys(PAGE_ICONS).sort()).toEqual(ids);
	});
});

describe("quick actions", () => {
	test("each one has its texts in both languages and an icon", () => {
		const ids = [...ACTION_IDS].sort();
		for (const { actions } of texts) {
			expect(Object.keys(actions).sort()).toEqual(ids);
			for (const { label, detail } of Object.values(actions)) expect(label && detail).toBeTruthy();
		}
		expect(Object.keys(ACTION_ICONS).sort()).toEqual(ids);
	});
	test("the switches also say how to turn them off", () => {
		for (const { actions } of texts) {
			const switches = Object.entries(actions).filter(([, action]) => "off" in action);
			expect(switches.map(([id]) => id).sort()).toEqual([
				"darkMode",
				"focusMode",
				"keepAwake",
				"microphone"
			]);
		}
	});
});

test("the words to find things are written as they are compared", () => {
	const words = [...SETTINGS_PAGES.map((page) => page.words), ...Object.values(ACTION_WORDS)];
	for (const text of words) expect(text).toBe(plain(text));
});

describe("web", () => {
	test("puts any text safely in the address of the chosen engine", () => {
		expect(webSearch("bing", "gato & perro?")).toEqual({
			engine: "Bing",
			url: "https://www.bing.com/search?q=gato%20%26%20perro%3F"
		});
	});
	test("or in one's own, when it is an address with a place for it", () => {
		expect(webSearch("https://www.ecosia.org/search?q=%s", "a&b $&")).toEqual({
			engine: "ecosia.org",
			url: "https://www.ecosia.org/search?q=a%26b%20%24%26"
		});
		for (const url of ["", "ecosia.org/?q=%s", "https://ecosia.org/?q=", "javascript:alert('%s')"])
			expect(isSearchUrl(url)).toBe(false);
	});
	test("Google when the setting says something else", () => {
		expect(webSearch("nope", "x").url).toBe("https://www.google.com/search?q=x");
	});
	test("knows an address from plain text", () => {
		expect(siteAddress("youtube.com")).toBe("https://youtube.com");
		for (const site of [
			"bbc.co.uk",
			"allegro.pl",
			"naver.co.kr",
			"yandex.ru",
			"baidu.cn",
			"sapo.pt"
		])
			expect(siteAddress(site)).toBe(`https://${site}`);
		for (const file of ["README.md", "main.py", "lib.rs", "build.sh", "app.js", "index.ts"])
			expect(siteAddress(file)).toBeNull();
		expect(siteAddress("www.gob.bo/inicio")).toBe("https://www.gob.bo/inicio");
		expect(siteAddress("http://192.168.0.1")).toBe("http://192.168.0.1");
		for (const text of ["informe.docx", "hola", "3.5", "a.b c.com", "javascript:alert(1)"])
			expect(siteAddress(text)).toBeNull();
	});
});
