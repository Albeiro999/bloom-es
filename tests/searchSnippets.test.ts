import { describe, expect, test } from "bun:test";
import {
	draftSnippet,
	dropSnippet,
	editSnippet,
	fillSnippet,
	findSnippets,
	parseSnippets,
	putSnippet,
	snippetQuery
} from "../src/search/snippets";

const list = [
	{ name: "firma", text: "Saludos,\nAna" },
	{ name: "correo", text: "ana@example.com" }
];

test("asked for with sn and a space", () => {
	expect(snippetQuery("sn firma")).toBe("firma");
	expect(snippetQuery("SN  a b")).toBe("a b");
	for (const text of ["sn", "snipping tool", "snfirma"]) expect(snippetQuery(text)).toBeNull();
});

test("written, replaced, edited and deleted from the search", () => {
	expect(draftSnippet("firma = a = b")).toEqual({ name: "firma", text: "a = b" });
	for (const text of ["firma", "firma =", "= hola", `x = ${"a".repeat(2001)}`])
		expect(draftSnippet(text)).toBeNull();
	expect(putSnippet(list, { name: "FIRMA", text: "x" })).toEqual([
		{ name: "FIRMA", text: "x" },
		list[1]
	]);
	expect(putSnippet(list, { name: "b", text: "x" })).toHaveLength(3);
	expect(dropSnippet(list, "Firma")).toEqual([list[1]]);
	const edited = editSnippet(list[0]);
	expect(edited).toBe("sn firma = Saludos,{enter}Ana");
	expect(draftSnippet(snippetQuery(edited)!)).toEqual({
		name: "firma",
		text: "Saludos,{enter}Ana"
	});
});

test("found by name first, then by what they say", () => {
	expect(findSnippets(list, "fir")).toEqual([list[0]]);
	expect(findSnippets(list, "example")).toEqual([list[1]]);
	expect(findSnippets(list, "zzz")).toEqual([]);
});

test("a saved list that is broken loses only what is broken", () => {
	expect(
		parseSnippets(JSON.stringify([...list, null, { name: "", text: "x" }, { name: "a" }]))
	).toEqual(list);
	for (const raw of [null, "{", "{}", "3"]) expect(parseSnippets(raw)).toEqual([]);
});

describe("placeholders", () => {
	const fill = (text: string, clipboard = "") =>
		fillSnippet(text, {
			now: new Date(2026, 11, 25, 9, 5),
			locale: "es-BO",
			hour12: false,
			clipboard
		});
	test("date, time, clipboard and line", () => {
		expect(fill("{date} {TIME}{enter}{clipboard}", "yo").text).toBe(
			"25/12/2026 9:05\nyo".replace("9:05", fill("{time}").text)
		);
		expect(fill("{time}").text).toMatch(/^0?9:05$/);
		expect(fill("{otro}").text).toBe("{otro}");
	});
	test("what the clipboard brings is pasted as it is", () => {
		expect(fill("a {clipboard}", "$& {date} {cursor}")).toEqual({
			text: "a $& {date} {cursor}",
			back: 0
		});
	});
	test("the caret is counted in characters from the end", () => {
		expect(fill("Hola {cursor}, chau 👋")).toEqual({ text: "Hola , chau 👋", back: 8 });
	});
});
