import { describe, expect, test } from "bun:test";
import {
	openSwitcher,
	rowStep,
	stepSwitcher,
	type AltTabWindow
} from "../src/components/AltTabOverlay";

const windows: AltTabWindow[] = Array.from({ length: 5 }, (_, i) => ({
	hwnd: i + 1,
	title: `Ventana ${i + 1}`,
	exe: "app.exe",
	app_name: "App",
	icon_url: null,
	thumb_url: null,
	minimized: false
}));
const at = (index: number) => ({ windows, at: index });

describe("abrir el cambiador", () => {
	test("sin ventanas no se abre", () => {
		expect(openSwitcher({ windows: [], selected_index: 0 })).toBeNull();
	});
	test("un índice fuera de la lista queda en el extremo", () => {
		expect(openSwitcher({ windows, selected_index: 1 })?.at).toBe(1);
		expect(openSwitcher({ windows, selected_index: 9 })?.at).toBe(4);
		expect(openSwitcher({ windows, selected_index: -3 })?.at).toBe(0);
	});
});

describe("avanzar", () => {
	test("da la vuelta en los dos extremos", () => {
		expect(stepSwitcher(at(4), 1).at).toBe(0);
		expect(stepSwitcher(at(0), -1).at).toBe(4);
	});
	test("aunque el salto sea mayor que la lista", () => {
		expect(stepSwitcher(at(1), 12).at).toBe(3);
		expect(stepSwitcher(at(1), -12).at).toBe(4);
	});
});

describe("teclas", () => {
	test("a los lados de a una", () => {
		expect(rowStep(at(0), "ArrowRight", 3)).toBe(1);
		expect(rowStep(at(0), "Tab", 3)).toBe(1);
		expect(rowStep(at(0), "ArrowLeft", 3)).toBe(-1);
	});
	test("arriba y abajo por filas, sin dar la vuelta", () => {
		expect(rowStep(at(1), "ArrowDown", 3)).toBe(3);
		expect(rowStep(at(4), "ArrowUp", 3)).toBe(-3);
		expect(rowStep(at(3), "ArrowDown", 3)).toBe(0);
		expect(rowStep(at(2), "ArrowUp", 3)).toBe(0);
	});
	test("las demás no hacen nada", () => {
		expect(rowStep(at(0), "a", 3)).toBeNull();
	});
});
