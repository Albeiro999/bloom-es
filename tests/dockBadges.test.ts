import { describe, expect, test } from "bun:test";

import { badgeForApp, badgeFromTitle, formatBadge, parseBadges } from "../src/dockBadges";

describe("badgeFromTitle", () => {
	test("número al principio: WhatsApp, Discord y webs", () => {
		expect(badgeFromTitle("(3) WhatsApp")).toBe(3);
		expect(badgeFromTitle("(2) Discord | #general | Servidor")).toBe(2);
		expect(badgeFromTitle("(12) Facebook - Google Chrome")).toBe(12);
	});
	test("número después de una bandeja de entrada conocida", () => {
		expect(badgeFromTitle("Recibidos (5) - ana@gmail.com - Gmail")).toBe(5);
		expect(badgeFromTitle("Inbox (7) - ana@gmail.com - Gmail")).toBe(7);
		expect(badgeFromTitle("Bandeja de entrada (4) - Outlook")).toBe(4);
		expect(badgeFromTitle("inbox (9) - Outlook")).toBe(9);
	});
	test("número después del nombre de una app de mensajería", () => {
		expect(badgeFromTitle("Telegram (4)")).toBe(4);
		expect(badgeFromTitle("WhatsApp (6) - Google Chrome")).toBe(6);
	});
	test("sin contador: sin insignia", () => {
		expect(badgeFromTitle("WhatsApp")).toBeNull();
		expect(badgeFromTitle("Discord")).toBeNull();
		expect(badgeFromTitle("Correo - ana@outlook.com - Outlook")).toBeNull();
		expect(badgeFromTitle("Inbox - ana@gmail.com - Gmail")).toBeNull();
		expect(badgeFromTitle("")).toBeNull();
	});
	test("falsos positivos", () => {
		expect(badgeFromTitle("Factura (2024).pdf - Adobe")).toBeNull();
		expect(badgeFromTitle("Capítulo (3) - Word")).toBeNull();
		expect(badgeFromTitle("Copia (2).txt")).toBeNull();
		expect(badgeFromTitle("(2024) Informe anual - Word")).toBeNull();
		expect(badgeFromTitle("Reinbox (3)")).toBeNull();
		expect(badgeFromTitle("Teams (2).docx - Word")).toBeNull();
		expect(badgeFromTitle("WhatsApp (2).txt - Bloc de notas")).toBeNull();
		expect(badgeFromTitle("(2).txt - Bloc de notas")).toBeNull();
	});
	test("separador de miles", () => {
		expect(badgeFromTitle("Inbox (1,234) - ana@gmail.com - Gmail")).toBe(1234);
		expect(badgeFromTitle("Recibidos (1.234) - ana@gmail.com - Gmail")).toBe(1234);
		expect(badgeFromTitle("(1.234) WhatsApp")).toBe(1234);
		expect(formatBadge(badgeFromTitle("Recibidos (1.234) - Gmail") ?? 0)).toBe("99+");
	});
	test("cero o número ilegible: sin insignia", () => {
		expect(badgeFromTitle("(0) WhatsApp")).toBeNull();
		expect(badgeFromTitle("(a) WhatsApp")).toBeNull();
		expect(badgeFromTitle("() WhatsApp")).toBeNull();
	});
});

describe("badgeForApp", () => {
	test("suma los títulos de todas las ventanas", () => {
		expect(badgeForApp(["(3) WhatsApp", "(2) WhatsApp"])).toBe(5);
		expect(badgeForApp(["(3) WhatsApp", "Otra ventana"])).toBe(3);
	});
	test("sin contadores devuelve null", () => {
		expect(badgeForApp(["WhatsApp", "Notas"])).toBeNull();
		expect(badgeForApp([])).toBeNull();
	});
});

describe("formatBadge", () => {
	test("tope 99+", () => {
		expect(formatBadge(1)).toBe("1");
		expect(formatBadge(99)).toBe("99");
		expect(formatBadge(100)).toBe("99+");
	});
});

describe("parseBadges", () => {
	test("apagado de fábrica", () => {
		expect(parseBadges(null)).toBe(false);
		expect(parseBadges("false")).toBe(false);
		expect(parseBadges("true")).toBe(true);
		expect(parseBadges("TRUE")).toBe(false);
	});
});
