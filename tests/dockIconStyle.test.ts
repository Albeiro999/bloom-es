import { describe, expect, test } from "bun:test";

import { parseIconStyle } from "../src/dockIconStyle";

describe("parseIconStyle", () => {
	test("null cae en system", () => {
		expect(parseIconStyle(null)).toBe("system");
	});
	test("mono es mono", () => {
		expect(parseIconStyle("mono")).toBe("mono");
	});
	test("system es system", () => {
		expect(parseIconStyle("system")).toBe("system");
	});
	test("bloom es bloom", () => {
		expect(parseIconStyle("bloom")).toBe("bloom");
	});
	test("MONO en mayúsculas cae en system", () => {
		expect(parseIconStyle("MONO")).toBe("system");
	});
	test("un valor desconocido cae en system", () => {
		expect(parseIconStyle("x")).toBe("system");
	});
});
