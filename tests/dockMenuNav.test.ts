import { describe, expect, test } from "bun:test";
import { NOWHERE, menuStep, stepGrid, stepIndex } from "../src/dockMenuNav";

describe("stepIndex", () => {
	test("las flechas dan la vuelta en los extremos", () => {
		expect(stepIndex("ArrowDown", 0, 3)).toBe(1);
		expect(stepIndex("ArrowDown", 2, 3)).toBe(0);
		expect(stepIndex("ArrowUp", 0, 3)).toBe(2);
		expect(stepIndex("ArrowUp", 2, 3)).toBe(1);
	});

	test("sin nada marcado: abajo va al primero y arriba al último", () => {
		expect(stepIndex("ArrowDown", -1, 4)).toBe(0);
		expect(stepIndex("ArrowUp", -1, 4)).toBe(3);
	});

	test("Inicio y Fin", () => {
		expect(stepIndex("Home", 2, 4)).toBe(0);
		expect(stepIndex("End", 0, 4)).toBe(3);
	});

	test("otra tecla, o una lista vacía, no mueve nada", () => {
		expect(stepIndex("a", 1, 4)).toBeNull();
		expect(stepIndex("Tab", 1, 4)).toBeNull();
		expect(stepIndex("ArrowDown", -1, 0)).toBeNull();
	});
});

describe("stepGrid", () => {
	test("de costado va de a uno, y de arriba abajo por filas enteras", () => {
		expect(stepGrid("ArrowRight", 3, 10, 4)).toBe(4);
		expect(stepGrid("ArrowLeft", 0, 10, 4)).toBe(9);
		expect(stepGrid("ArrowDown", 1, 10, 4)).toBe(5);
		expect(stepGrid("ArrowUp", 5, 10, 4)).toBe(1);
	});

	test("en los bordes se queda dentro de la cuadrícula", () => {
		expect(stepGrid("ArrowDown", 8, 10, 4)).toBe(9);
		expect(stepGrid("ArrowUp", 2, 10, 4)).toBe(0);
		expect(stepGrid("ArrowDown", -1, 10, 4)).toBe(0);
		expect(stepGrid("ArrowUp", -1, 10, 4)).toBe(9);
		expect(stepGrid("End", 2, 10, 4)).toBe(9);
	});
});

describe("menuStep", () => {
	// Fila 1 con un submenú de tres opciones.
	const rows = [0, 3, 0, 0];

	test("recorre el menú entero y saltea lo que no es una fila", () => {
		let at = NOWHERE;
		const seen: number[] = [];
		for (let i = 0; i < 5; i++) {
			const step = menuStep("ArrowDown", at, rows);
			if (!step || step === "close" || !("go" in step)) throw new Error("se detuvo");
			at = step.go;
			seen.push(at.row);
		}
		expect(seen).toEqual([0, 1, 2, 3, 0]);
	});

	test("Enter y espacio eligen la fila marcada", () => {
		expect(menuStep("Enter", { row: 2, sub: null }, rows)).toEqual({ run: { row: 2, sub: null } });
		expect(menuStep(" ", { row: 2, sub: null }, rows)).toEqual({ run: { row: 2, sub: null } });
		expect(menuStep("Enter", NOWHERE, rows)).toBeNull();
	});

	test("derecha y Enter entran al submenú; izquierda y Esc vuelven a su fila", () => {
		expect(menuStep("ArrowRight", { row: 1, sub: null }, rows)).toEqual({ go: { row: 1, sub: 0 } });
		expect(menuStep("Enter", { row: 1, sub: null }, rows)).toEqual({ go: { row: 1, sub: 0 } });
		expect(menuStep("ArrowLeft", { row: 1, sub: 2 }, rows)).toEqual({ go: { row: 1, sub: null } });
		expect(menuStep("Escape", { row: 1, sub: 2 }, rows)).toEqual({ go: { row: 1, sub: null } });
	});

	test("dentro del submenú las flechas no se salen de él", () => {
		expect(menuStep("ArrowDown", { row: 1, sub: 2 }, rows)).toEqual({ go: { row: 1, sub: 0 } });
		expect(menuStep("End", { row: 1, sub: 0 }, rows)).toEqual({ go: { row: 1, sub: 2 } });
		expect(menuStep("Enter", { row: 1, sub: 2 }, rows)).toEqual({ run: { row: 1, sub: 2 } });
	});

	test("un submenú que abrió el mouse no captura las flechas hasta entrar", () => {
		const open = { row: 1, sub: -1 };
		expect(menuStep("ArrowDown", open, rows)).toEqual({ go: { row: 2, sub: null } });
		expect(menuStep("ArrowRight", open, rows)).toEqual({ go: { row: 1, sub: 0 } });
		expect(menuStep("Escape", open, rows)).toBe("close");
	});

	test("Esc cierra, y las demás teclas no hacen nada", () => {
		expect(menuStep("Escape", { row: 0, sub: null }, rows)).toBe("close");
		expect(menuStep("Escape", NOWHERE, rows)).toBe("close");
		expect(menuStep("ArrowRight", { row: 0, sub: null }, rows)).toBeNull();
		expect(menuStep("ArrowLeft", { row: 0, sub: null }, rows)).toBeNull();
		expect(menuStep("x", { row: 0, sub: null }, rows)).toBeNull();
	});
});
