import { describe, expect, test } from "bun:test";
import {
	colorFormats,
	groupPrograms,
	hidesBrightness,
	parseColors,
	pushColor,
	wcagContrast,
	wcagLevel
} from "../src/components/ControlCenter";

const monitor = (supports_ddc: boolean) => ({
	id: "1",
	name: "M",
	brightness: 0,
	supports_ddc,
	supports_contrast: false,
	supports_input: false
});

describe("hidesBrightness", () => {
	test("only when Windows answered that nothing can be changed", () => {
		expect(hidesBrightness(null)).toBe(false);
		expect(hidesBrightness({ has_internal: false, monitors: [] })).toBe(true);
		expect(hidesBrightness({ has_internal: false, monitors: [monitor(false)] })).toBe(true);
		expect(hidesBrightness({ has_internal: false, monitors: [monitor(true)] })).toBe(false);
		expect(hidesBrightness({ has_internal: true, monitors: [] })).toBe(false);
	});
});

test("groupPrograms: one per exe, muted only when every process is", () => {
	expect(
		groupPrograms([
			{ pid: 1, exe: "C:\\a\\Brave.EXE", muted: true },
			{ pid: 2, exe: "C:\\a\\Brave.EXE", muted: false },
			{ pid: 3, exe: "", muted: false }
		])
	).toEqual([{ name: "Brave", pids: [1, 2], muted: false }]);
});

describe("colors", () => {
	test("formats", () => {
		expect(colorFormats("#FF0000")).toEqual({
			hex: "#ff0000",
			rgb: "rgb(255, 0, 0)",
			hsl: "hsl(0, 100%, 50%)",
			oklch: "oklch(62.8% 0.258 29.2)"
		});
		expect(colorFormats("#ffffff").oklch).toBe("oklch(100.0% 0 0)");
	});
	test("WCAG contrast and level", () => {
		expect(wcagContrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
		expect(wcagContrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
		expect(wcagContrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
		expect(wcagLevel(7)).toBe("AAA");
		expect(wcagLevel(4.5)).toBe("AA");
		expect(wcagLevel(4.49)).toBeNull();
	});
	test("history: newest first, no repeats, ten at most", () => {
		const ten = Array.from({ length: 10 }, (_, i) => `#00000${i}`);
		expect(pushColor(ten, "#000005").slice(0, 2)).toEqual(["#000005", "#000000"]);
		expect(pushColor(ten, "#AAAAAA")).toHaveLength(10);
		expect(pushColor(ten, "#AAAAAA")[0]).toBe("#aaaaaa");
	});
	test("parseColors keeps only valid hex", () => {
		expect(parseColors(null)).toEqual([]);
		expect(parseColors("nope")).toEqual([]);
		expect(parseColors('{"a":1}')).toEqual([]);
		expect(parseColors('["#ABCDEF", "#abcdef", "red", 5, "#12345"]')).toEqual(["#abcdef"]);
	});
});
