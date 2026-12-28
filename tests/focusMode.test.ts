import { describe, expect, test } from "bun:test";
import { effectiveDockMode, NOTICES, noticeOn, peekAllowed } from "../src/focusMode";

describe("peekAllowed", () => {
	test("sin modo concentración, los avisos se muestran", () => {
		expect(peekAllowed(false)).toBe(true);
		expect(peekAllowed(false, true)).toBe(true);
	});
	test("con modo concentración, los avisos se silencian", () => {
		expect(peekAllowed(true)).toBe(false);
	});
	test("con modo concentración, un aviso forzado (temporizador) sí suena", () => {
		expect(peekAllowed(true, true)).toBe(true);
	});
});

describe("effectiveDockMode", () => {
	test("sin modo concentración respeta el modo del Dock", () => {
		expect(effectiveDockMode("fixed", false)).toBe("fixed");
		expect(effectiveDockMode("smart", false)).toBe("smart");
		expect(effectiveDockMode("peek", false)).toBe("peek");
	});
	test("con modo concentración nunca reserva espacio (peek)", () => {
		expect(effectiveDockMode("fixed", true)).toBe("peek");
		expect(effectiveDockMode("smart", true)).toBe("peek");
	});
});

describe("la tabla de avisos", () => {
	const saved = (values: Record<string, string>) => (key: string) => values[key] ?? null;
	test("cada aviso tiene su propia clave", () => {
		expect(new Set(NOTICES.map(({ key }) => key)).size).toBe(NOTICES.length);
	});
	test("sin guardar, vale el valor de fábrica", () => {
		expect(noticeOn("charger", saved({}))).toBe(true);
		expect(noticeOn("transfers", saved({}))).toBe(false);
	});
	test("lo guardado manda", () => {
		expect(noticeOn("charger", saved({ "bloom-notice-charger": "false" }))).toBe(false);
		expect(noticeOn("greeting", saved({ "bloom-day-greeting": "true" }))).toBe(true);
	});
});
