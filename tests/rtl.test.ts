import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { levelAt } from "../src/components/ControlCenter";
import { isRtlLocale } from "../src/i18n";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

describe("isRtlLocale", () => {
	test("goes by the language, however the tag is written", () => {
		for (const tag of ["ar", "he", "fa", "ur", "ar-EG", "FA_ir"])
			expect(isRtlLocale(tag)).toBe(true);
		for (const tag of ["es", "en", "pt-BR", "ru", "arn"]) expect(isRtlLocale(tag)).toBe(false);
	});
});

describe("levelAt", () => {
	test("fills from where reading starts", () => {
		expect(levelAt(125, 100, 100, 1)).toBe(25);
		expect(levelAt(125, 100, 100, -1)).toBe(75);
	});
	test("stays between 0 and 100", () => {
		expect(levelAt(50, 100, 100, 1)).toBe(0);
		expect(levelAt(250, 100, 100, 1)).toBe(100);
		expect(levelAt(50, 100, 100, -1)).toBe(100);
		expect(levelAt(250, 100, 100, -1)).toBe(0);
	});
});

const sheets = [
	"App.css",
	"Dock.css",
	"Overlay.css",
	"components/ControlCenter.css",
	"components/WeatherPanel.css",
	"components/DockPreview.css",
	"components/DockMenu.css"
];

/** Places of the screen, not of the text. */
const PHYSICAL =
	/\.dock-side-(left|right)|\.dock-reach|\.edge-surface|\.screen-corner|^\.(top|bottom)-(left|right)$|^\.side-content\.(left|right)$|^\.menu-flyout(\.to-left)?$|^\.add-app-popup$/;

function physical(css: string): string[] {
	const found: string[] = [];
	for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
		if (PHYSICAL.test(selector.trim())) continue;
		for (const line of body.split(";").map((part) => part.trim())) {
			// Centred with a translate: the same on both sides.
			if (line === "left: 50%") continue;
			if (/^((margin|padding|border)-(left|right)|left\s*:|right\s*:|text-align:\s*(left|right))/.test(line))
				found.push(`${selector.trim()} { ${line} }`);
		}
	}
	return found;
}

describe("style sheets", () => {
	test("say start and end, not left and right", () => {
		for (const sheet of sheets) expect({ sheet, left: physical(read(sheet)) }).toEqual({ sheet, left: [] });
	});
	test("each window brings the direction rules", () => {
		for (const sheet of ["App.css", "Dock.css", "Overlay.css"])
			expect(read(sheet)).toContain('@import "./rtl.css";');
		expect(read("rtl.css")).toMatch(/\[dir="rtl"\] \.dir-flip \{\s*transform: scaleX\(-1\);/);
	});
});
