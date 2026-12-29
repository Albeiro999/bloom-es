import { describe, expect, test } from "bun:test";

import {
	NOTES_MAX_LENGTH,
	addTask,
	applyEdit,
	clampNotes,
	dropTask,
	nextTask,
	noteLines,
	toEditor,
	toSaved,
	toggleTask,
	typedTask
} from "../src/notes";

describe("clampNotes", () => {
	test("deja pasar texto corto", () => {
		expect(clampNotes("hola")).toBe("hola");
	});
	test("acepta exactamente el máximo", () => {
		const text = "a".repeat(NOTES_MAX_LENGTH);
		expect(clampNotes(text)).toBe(text);
	});
	test("recorta lo que pasa de 5000", () => {
		expect(NOTES_MAX_LENGTH).toBe(5000);
		expect(clampNotes("a".repeat(NOTES_MAX_LENGTH + 10))).toHaveLength(NOTES_MAX_LENGTH);
	});
	test("no parte un par sustituto en el corte", () => {
		const result = clampNotes(`${"a".repeat(NOTES_MAX_LENGTH - 1)}😀`);
		expect(result).toHaveLength(NOTES_MAX_LENGTH - 1);
		expect(result).toBe("a".repeat(NOTES_MAX_LENGTH - 1));
	});
});

describe("lo guardado y lo que se ve", () => {
	const saved =
		"Compras\n[ ] pan\n[x] leche\n  [ ] con sangría\n\n[ ]sin espacio\n- guion [ ] suelto";
	test("cada casilla es un carácter, y se guarda como texto plano", () => {
		const text = toEditor(saved);
		expect(text).toBe(
			"Compras\n☐\u2007pan\n☑\u2007leche\n  ☐\u2007con sangría\n\n[ ]sin espacio\n- guion [ ] suelto"
		);
		expect(toSaved(text)).toBe(saved);
	});
	test("una nota de antes, sin casillas, queda igual", () => {
		const old = "Comprar entradas\nLlamar a la imprenta - martes\n";
		expect(toEditor(old)).toBe(old);
		expect(toSaved(old)).toBe(old);
	});
	test("una casilla vacía al final no se come el renglón siguiente", () => {
		expect(toSaved("☐\n\nfin")).toBe("[ ] \n\nfin");
	});
});

describe("noteLines", () => {
	test("dice dónde empieza cada renglón y si es tarea", () => {
		expect(noteLines("uno\n ☑\u2007dos")).toEqual([
			{ start: 0, indent: "", box: "", done: false, text: "uno" },
			{ start: 4, indent: " ", box: "☑\u2007", done: true, text: "dos" }
		]);
	});
});

describe("toggleTask", () => {
	test("marca y desmarca", () => {
		const text = "uno\n  ☐\u2007pan";
		const done = applyEdit(text, toggleTask(noteLines(text)[1]));
		expect(done).toBe("uno\n  ☑\u2007pan");
		expect(applyEdit(done, toggleTask(noteLines(done)[1]))).toBe(text);
	});
});

describe("al escribir", () => {
	const type = (text: string) => {
		const edit = typedTask(text, text.length);
		return edit && applyEdit(text, edit);
	};
	test("«- », «[] » y «[x] » al empezar un renglón hacen una casilla", () => {
		expect(type("- ")).toBe("☐\u2007");
		expect(type("uno\n  [] ")).toBe("uno\n  ☐\u2007");
		expect(type("[ ] ")).toBe("☐\u2007");
		expect(type("[x] ")).toBe("☑\u2007");
	});
	test("en medio de una frase, o sin el espacio, no", () => {
		expect(type("hola - ")).toBeNull();
		expect(type("-")).toBeNull();
		expect(type("-- ")).toBeNull();
	});
	test("Enter sigue la lista con otra casilla", () => {
		const text = "  ☑\u2007pan";
		expect(applyEdit(text, nextTask(text, text.length)!)).toBe("  ☑\u2007pan\n  ☐\u2007");
	});
	test("Enter en medio de una tarea la parte en dos", () => {
		const text = "☐\u2007pan leche";
		expect(applyEdit(text, nextTask(text, 5)!)).toBe("☐\u2007pan\n☐\u2007 leche");
	});
	test("Enter en una casilla vacía termina la lista", () => {
		const text = "☑\u2007pan\n☐\u2007";
		expect(applyEdit(text, nextTask(text, text.length)!)).toBe("☑\u2007pan\n");
	});
	test("Enter en un renglón normal o antes de la casilla no hace nada especial", () => {
		expect(nextTask("hola", 4)).toBeNull();
		expect(nextTask("☐\u2007pan", 0)).toBeNull();
	});
	test("Retroceso junto a la casilla la quita entera", () => {
		const text = "uno\n ☐\u2007pan";
		expect(applyEdit(text, dropTask(text, 7)!)).toBe("uno\n pan");
		expect(dropTask(text, 8)).toBeNull();
		expect(dropTask(text, 3)).toBeNull();
	});
});

describe("addTask", () => {
	const add = (text: string, caret: number) => toSaved(applyEdit(text, addTask(text, caret)));
	test("en una nota vacía o en una línea vacía, ahí mismo", () => {
		expect(add("", 0)).toBe("[ ] ");
		expect(add("uno\n\ndos", 4)).toBe("uno\n[ ] \ndos");
	});
	test("con algo escrito, en una línea nueva debajo", () => {
		expect(add("uno\ndos", 1)).toBe("uno\n[ ] \ndos");
		expect(add("uno", 0)).toBe("uno\n[ ] ");
	});
});
