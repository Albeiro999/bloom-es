import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { render } from "../web/render";
import { en } from "../web/text/en";
import { es } from "../web/text/es";

const template = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
const markers = [...template.matchAll(/\{\{(\w+)\}\}/g)].map(([, key]) => key);

test("both languages have the same keys, and lists as long", () => {
	expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
	for (const [key, value] of Object.entries(es))
		if (Array.isArray(value)) expect(en[key as keyof typeof es]).toHaveLength(value.length);
});

test("no text is empty", () => {
	for (const words of [es, en])
		for (const [key, value] of Object.entries(words))
			for (const text of typeof value === "string" ? [value] : Object.values(value))
				expect(text.trim(), key).not.toBe("");
});

test("every marker of the template has its text", () => {
	expect(markers.length).toBeGreaterThan(50);
	for (const words of [es, en])
		for (const key of markers) expect(typeof words[key as keyof typeof es], key).toBe("string");
});

test("what a release lacks is not offered", () => {
	for (const words of [es, en]) {
		const all = render(template, words, { winget: true, portable: true });
		expect(all).not.toContain("{{");
		expect(all).toContain("winget install");
		expect(all).toContain("portable.zip");
		const none = render(template, words, { winget: false, portable: false });
		expect(none).not.toContain("{{");
		expect(none).not.toContain("winget");
		expect(none).not.toContain("portable.zip");
		expect(none).not.toContain("SLSA");
		expect(none).toContain("/actions");
	}
});
