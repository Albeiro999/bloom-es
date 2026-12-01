import { describe, expect, test } from "bun:test";

import {
	CLIPBOARD_ENTRY_MAX,
	CLIPBOARD_MAX_ENTRIES,
	parseHistory,
	pushEntry
} from "../src/clipboardHistory";

describe("pushEntry", () => {
	test("agrega arriba", () => {
		expect(pushEntry(["a"], "b")).toEqual(["b", "a"]);
	});
	test("deduplica: si ya está, sube arriba", () => {
		expect(pushEntry(["a", "b", "c"], "c")).toEqual(["c", "a", "b"]);
	});
	test("ignora vacío y solo espacios", () => {
		expect(pushEntry(["a"], "")).toEqual(["a"]);
		expect(pushEntry(["a"], "   \n\t")).toEqual(["a"]);
	});
	test("máximo 20 por defecto, se cae el más viejo", () => {
		let list: string[] = [];
		for (let i = 0; i < 25; i++) list = pushEntry(list, `t${i}`);
		expect(CLIPBOARD_MAX_ENTRIES).toBe(20);
		expect(list).toHaveLength(20);
		expect(list[0]).toBe("t24");
		expect(list[19]).toBe("t5");
	});
	test("respeta un máximo propio", () => {
		expect(pushEntry(["a", "b"], "c", 2)).toEqual(["c", "a"]);
	});
	test("ignora los textos de más de 2000 caracteres en vez de recortarlos", () => {
		expect(CLIPBOARD_ENTRY_MAX).toBe(2000);
		expect(pushEntry(["a"], "a".repeat(CLIPBOARD_ENTRY_MAX + 1))).toEqual(["a"]);
		const exact = "a".repeat(CLIPBOARD_ENTRY_MAX);
		expect(pushEntry([], exact)).toEqual([exact]);
	});
	test("cuenta caracteres, no unidades UTF-16 (un emoji es uno)", () => {
		const emojis = "😀".repeat(CLIPBOARD_ENTRY_MAX);
		expect(pushEntry([], emojis)).toEqual([emojis]);
		expect(pushEntry([], `${emojis}😀`)).toEqual([]);
	});
	test("no modifica la lista original", () => {
		const list = ["a"];
		pushEntry(list, "b");
		expect(list).toEqual(["a"]);
	});
});

describe("parseHistory", () => {
	test("null o JSON roto da lista vacía", () => {
		expect(parseHistory(null)).toEqual([]);
		expect(parseHistory("basura")).toEqual([]);
		expect(parseHistory('{"a":1}')).toEqual([]);
	});
	test("lee una lista válida", () => {
		expect(parseHistory('["b","a"]')).toEqual(["b", "a"]);
	});
	test("descarta los textos de más de 2000 caracteres", () => {
		const raw = JSON.stringify(["a", "b".repeat(CLIPBOARD_ENTRY_MAX + 1)]);
		expect(parseHistory(raw)).toEqual(["a"]);
	});
	test("descarta lo que no es texto, vacíos y duplicados, y respeta el máximo", () => {
		expect(parseHistory('["a",1,null,"  ","a","b"]')).toEqual(["a", "b"]);
		const many = JSON.stringify(Array.from({ length: 30 }, (_, i) => `t${i}`));
		const parsed = parseHistory(many);
		expect(parsed).toHaveLength(20);
		expect(parsed[0]).toBe("t0");
	});
});
