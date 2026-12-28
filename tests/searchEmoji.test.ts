import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import {
	addRecent,
	emojiQuery,
	findEmoji,
	loadEmoji,
	parseTone,
	withTone,
	type Emoji
} from "../src/search/emoji";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
let all: Emoji[];
beforeAll(async () => {
	all = await loadEmoji();
});
const find = (text: string, recent: string[] = []) =>
	findEmoji(all, text, recent).map(({ char }) => char);

test("asked for with a colon", () => {
	expect(emojiQuery(":fuego")).toBe("fuego");
	expect(emojiQuery(":")).toBe("");
	for (const text of ["fuego", ":)", ":/", "::1", "a:b"]) expect(emojiQuery(text)).toBeNull();
});

describe("found", () => {
	test("in Spanish and in English, without accents", () => {
		expect(find("fuego")[0]).toBe("🔥");
		expect(find("fire")[0]).toBe("🔥");
		expect(find("corazon")).toContain("❤️");
		expect(find("arrow")).toContain("→");
		expect(find("shrug")).toContain("¯\\_(ツ)_/¯");
		expect(find("bolivia")[0]).toBe("🇧🇴");
		expect(find("zzzzz")).toEqual([]);
	});
	test("with nothing typed, the last ones used and the common ones", () => {
		expect(find("", ["🔥", "🐱"]).slice(0, 2)).toEqual(["🔥", "🐱"]);
		expect(find("").length).toBeGreaterThan(5);
	});
	test("recent ones win a tie", () => {
		const [first, second] = find("cara");
		expect(find("cara", [second])[0]).toBe(second);
		expect(first).not.toBe(second);
	});
});

test("the list is whole: names in both languages and nothing twice", () => {
	expect(all.length).toBeGreaterThan(1500);
	expect(new Set(all.map(({ char }) => char)).size).toBe(all.length);
	for (const { char, en, es } of all) expect([char, en, es].every(Boolean)).toBe(true);
	expect(all.some(({ char }) => char.includes("\\u"))).toBe(false);
});

test("a skin tone makes one emoji of it", () => {
	const by = (char: string) => all.find((emoji) => emoji.char === char)!;
	expect(withTone(by("👍"), 0)).toBe("👍");
	expect(withTone(by("👍"), 5)).toBe("👍🏿");
	expect(withTone(by("✌️"), 1)).toBe("✌🏻");
	expect(withTone(by("🔥"), 3)).toBe("🔥");
	const graphemes = new Intl.Segmenter();
	for (const emoji of all.filter(({ tones }) => tones))
		expect([...graphemes.segment(withTone(emoji, 3))]).toHaveLength(1);
	expect([parseTone("3"), parseTone("9"), parseTone(null)]).toEqual([3, 0, 0]);
});

test("the recent ones do not repeat nor grow without end", () => {
	expect(addRecent(["a", "b"], "b")).toEqual(["b", "a"]);
	expect(
		addRecent(
			Array.from({ length: 40 }, (_, i) => `${i}`),
			"x"
		)
	).toHaveLength(24);
});

test("less than 120 KB, and loaded only when asked for", () => {
	expect(statSync(new URL("../src/search/emojiData.ts", import.meta.url)).size).toBeLessThan(
		120_000
	);
	expect(read("src/search/emoji.ts")).not.toMatch(/^import .*emojiData/m);
	for (const file of ["src/components/Launcher.tsx", "src/search/results.ts"])
		expect(read(file)).not.toContain("emojiData");
});
