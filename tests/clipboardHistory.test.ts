import { describe, expect, test } from "bun:test";

import {
	CLIPBOARD_ENTRY_MAX,
	CLIPBOARD_MAX_ENTRIES,
	clipKind,
	parseHistory,
	pushEntry,
	removeEntry,
	restoreEntries,
	searchEntries
} from "../src/clipboardHistory";

const texts = (list: { text: string }[]) => list.map((item) => item.text);

describe("pushEntry", () => {
	test("agrega arriba con la hora", () => {
		expect(pushEntry([{ text: "a", at: 1 }], "b", 5)).toEqual([
			{ text: "b", at: 5 },
			{ text: "a", at: 1 }
		]);
	});
	test("deduplica: si ya está, sube arriba con la hora nueva", () => {
		const list = [
			{ text: "a", at: 1 },
			{ text: "b", at: 2 },
			{ text: "c", at: 3 }
		];
		expect(pushEntry(list, "c", 9)).toEqual([
			{ text: "c", at: 9 },
			{ text: "a", at: 1 },
			{ text: "b", at: 2 }
		]);
	});
	test("ignora vacío y solo espacios", () => {
		const list = [{ text: "a", at: 1 }];
		expect(pushEntry(list, "")).toEqual(list);
		expect(pushEntry(list, "   \n\t")).toEqual(list);
	});
	test("máximo 20 por defecto, se cae el más viejo", () => {
		let list: ReturnType<typeof pushEntry> = [];
		for (let i = 0; i < 25; i++) list = pushEntry(list, `t${i}`, i);
		expect(CLIPBOARD_MAX_ENTRIES).toBe(20);
		expect(list).toHaveLength(20);
		expect(list[0].text).toBe("t24");
		expect(list[19].text).toBe("t5");
	});
	test("respeta un máximo propio", () => {
		expect(
			texts(
				pushEntry(
					[
						{ text: "a", at: 1 },
						{ text: "b", at: 2 }
					],
					"c",
					3,
					2
				)
			)
		).toEqual(["c", "a"]);
	});
	test("ignora los textos de más de 2000 caracteres en vez de recortarlos", () => {
		expect(CLIPBOARD_ENTRY_MAX).toBe(2000);
		const list = [{ text: "a", at: 1 }];
		expect(pushEntry(list, "a".repeat(CLIPBOARD_ENTRY_MAX + 1))).toEqual(list);
		expect(texts(pushEntry([], "a".repeat(CLIPBOARD_ENTRY_MAX)))).toEqual([
			"a".repeat(CLIPBOARD_ENTRY_MAX)
		]);
	});
	test("cuenta caracteres, no unidades UTF-16 (un emoji es uno)", () => {
		const emojis = "😀".repeat(CLIPBOARD_ENTRY_MAX);
		expect(texts(pushEntry([], emojis))).toEqual([emojis]);
		expect(pushEntry([], `${emojis}😀`)).toEqual([]);
	});
	test("no modifica la lista original", () => {
		const list = [{ text: "a", at: 1 }];
		pushEntry(list, "b");
		expect(list).toEqual([{ text: "a", at: 1 }]);
	});
});

describe("removeEntry", () => {
	test("quita solo el texto indicado", () => {
		const list = [
			{ text: "a", at: 1 },
			{ text: "b", at: 2 }
		];
		expect(removeEntry(list, "a")).toEqual([{ text: "b", at: 2 }]);
		expect(removeEntry(list, "zzz")).toEqual(list);
	});
});

describe("restoreEntries", () => {
	const [a, b, c] = ["a", "b", "c"].map((text, i) => ({ text, at: 9 - i }));
	test("deshace un borrado en su lugar", () => {
		expect(restoreEntries([a, c], [a, b, c])).toEqual([a, b, c]);
		expect(restoreEntries([], [a, b, c])).toEqual([a, b, c]);
	});
	test("lo copiado después queda arriba y no se repite", () => {
		const again = { text: "b", at: 50 };
		const fresh = { text: "z", at: 60 };
		expect(restoreEntries([fresh, again], [a, b, c])).toEqual([fresh, again, a, c]);
	});
});

describe("searchEntries", () => {
	const list = [
		{ text: "Reunión el jueves", at: 3 },
		{ text: "https://github.com", at: 2 },
		{ text: "jueves: pan", at: 1 }
	];
	test("sin importar tildes, mayúsculas ni orden", () => {
		expect(texts(searchEntries(list, "JUEVES reunion"))).toEqual(["Reunión el jueves"]);
		expect(texts(searchEntries(list, "jueves"))).toEqual(["Reunión el jueves", "jueves: pan"]);
	});
	test("vacía muestra todo", () => {
		expect(searchEntries(list, "  ")).toEqual(list);
	});
});

describe("clipKind", () => {
	test("reconoce enlaces, correos, colores, código y texto", () => {
		expect(clipKind("https://bloom.sehaz.space/docs")).toBe("link");
		expect(clipKind("www.ejemplo.com")).toBe("link");
		expect(clipKind("ana@ejemplo.com")).toBe("email");
		expect(clipKind("#1e90ff")).toBe("color");
		expect(clipKind("#fff")).toBe("color");
		expect(clipKind("const x = 1;\nreturn x;")).toBe("code");
		expect(clipKind("compra pan y leche")).toBe("text");
		expect(clipKind("ver 3 cosas; luego")).toBe("text");
		expect(clipKind("rgb(30, 144, 255)")).toBe("color");
		expect(clipKind("<li class='a'>uno</li>")).toBe("code");
		expect(clipKind("def suma(a, b):\n    return a + b")).toBe("code");
	});
	test("una frase no es código por empezar como una declaración", () => {
		for (const text of [
			"let me know",
			"import duties went up",
			"class at 5",
			"lista:\n- pan\n- leche"
		])
			expect([text, clipKind(text)]).toEqual([text, "text"]);
	});
});

describe("parseHistory", () => {
	test("null o JSON roto da lista vacía", () => {
		expect(parseHistory(null)).toEqual([]);
		expect(parseHistory("basura")).toEqual([]);
		expect(parseHistory('{"a":1}')).toEqual([]);
	});
	test("lee la lista vieja de textos (sin hora) sin perder nada", () => {
		expect(parseHistory('["b","a"]')).toEqual([
			{ text: "b", at: 0 },
			{ text: "a", at: 0 }
		]);
	});
	test("lee la lista nueva con horas", () => {
		expect(parseHistory('[{"text":"b","at":20},{"text":"a","at":10}]')).toEqual([
			{ text: "b", at: 20 },
			{ text: "a", at: 10 }
		]);
	});
	test("descarta los textos de más de 2000 caracteres", () => {
		const raw = JSON.stringify(["a", "b".repeat(CLIPBOARD_ENTRY_MAX + 1)]);
		expect(texts(parseHistory(raw))).toEqual(["a"]);
	});
	test("descarta lo que no es texto, vacíos y duplicados, y respeta el máximo", () => {
		expect(texts(parseHistory('["a",1,null,"  ","a","b",{"at":5}]'))).toEqual(["a", "b"]);
		const many = JSON.stringify(Array.from({ length: 30 }, (_, i) => `t${i}`));
		const parsed = parseHistory(many);
		expect(parsed).toHaveLength(20);
		expect(parsed[0].text).toBe("t0");
	});
});
