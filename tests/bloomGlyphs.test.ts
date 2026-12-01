import { describe, expect, test } from "bun:test";

import { extraGlyph, glyphForApp } from "../src/bloomGlyphs";

const icon = (name: string) => ({ kind: "icon", icon: name });

describe("glyphForApp", () => {
	test("navegadores van a Globe", () => {
		expect(glyphForApp("Google Chrome", "chrome.exe")).toEqual(icon("Globe"));
		expect(glyphForApp("Microsoft Edge")).toEqual(icon("Globe"));
		expect(glyphForApp("Firefox")).toEqual(icon("Globe"));
	});
	test("mensajería va a MessageCircle", () => {
		expect(glyphForApp("Discord", "Discord.exe")).toEqual(icon("MessageCircle"));
		expect(glyphForApp("WhatsApp")).toEqual(icon("MessageCircle"));
	});
	test("el orden importa: youtube music antes que youtube", () => {
		expect(glyphForApp("YouTube Music")).toEqual(icon("Music"));
		expect(glyphForApp("YouTube")).toEqual(icon("Play"));
	});
	test("el nombre manda sobre el exe (PWAs bajo el navegador)", () => {
		expect(glyphForApp("YouTube Music", "C:\\Program Files\\Microsoft\\Edge\\msedge.exe")).toEqual(icon("Music"));
		expect(glyphForApp("WhatsApp", "C:\\Chrome\\chrome.exe")).toEqual(icon("MessageCircle"));
		expect(glyphForApp("Mi app web", "C:\\Chrome\\chrome.exe")).toEqual(icon("Globe"));
	});
	test("código y terminal", () => {
		expect(glyphForApp("Visual Studio Code", "Code.exe")).toEqual(icon("Code2"));
		expect(glyphForApp("Windows PowerShell")).toEqual(icon("Terminal"));
		expect(glyphForApp("Símbolo del sistema")).toEqual(icon("Terminal"));
	});
	test("ignora acentos y mayúsculas", () => {
		expect(glyphForApp("CONFIGURACIÓN")).toEqual(icon("Settings"));
		expect(glyphForApp("Cámara")).toEqual(icon("Camera"));
		expect(glyphForApp("Bloc de notas")).toEqual(icon("NotebookPen"));
	});
	test("usa el exe sin extensión", () => {
		expect(glyphForApp("Algo raro", "Spotify.exe")).toEqual(icon("Music"));
		expect(glyphForApp("Algo raro", "C:\\Games\\steam.exe")).toEqual(icon("Gamepad2"));
	});
	test("juegos, oficina y otros", () => {
		expect(glyphForApp("Steam")).toEqual(icon("Gamepad2"));
		expect(glyphForApp("Excel")).toEqual(icon("Sheet"));
		expect(glyphForApp("Claude")).toEqual(icon("Sparkles"));
		expect(glyphForApp("WinRAR")).toEqual(icon("Archive"));
	});
	test("desconocida lleva monograma en mayúscula", () => {
		expect(glyphForApp("zxqv app", "zxqv.exe")).toEqual({ kind: "monogram", letter: "Z" });
	});
	test("monograma salta símbolos iniciales", () => {
		expect(glyphForApp("  ·zxqv")).toEqual({ kind: "monogram", letter: "Z" });
	});
	test("vacía o sin alfanuméricos da ?", () => {
		expect(glyphForApp("")).toEqual({ kind: "monogram", letter: "?" });
		expect(glyphForApp("---", null)).toEqual({ kind: "monogram", letter: "?" });
	});
});

describe("extraGlyph", () => {
	test("carpetas, discos y papelera", () => {
		expect(extraGlyph("folder")).toEqual(icon("Folder"));
		expect(extraGlyph("custom")).toEqual(icon("Folder"));
		expect(extraGlyph("drive")).toEqual(icon("HardDrive"));
		expect(extraGlyph("recycle-bin")).toEqual(icon("Trash2"));
	});
});
