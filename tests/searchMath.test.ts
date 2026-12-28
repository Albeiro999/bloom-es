import { describe, expect, test } from "bun:test";
import { calculate, convertUnits, parseNumber, plain } from "../src/search/math";

describe("calculate", () => {
	test("follows operator precedence", () => {
		expect(calculate("2+3*4")).toBe(14);
		expect(calculate("(2+3)*4")).toBe(20);
		expect(calculate("-2^2")).toBe(-4);
		expect(calculate("2^3^2")).toBe(512);
		expect(calculate("2^-1")).toBe(0.5);
	});
	test("reads percentages the way people say them", () => {
		expect(calculate("15% de 200")).toBe(30);
		expect(calculate("200 + 10%")).toBe(220);
		expect(calculate("200 - 10%")).toBe(180);
		expect(calculate("50%")).toBe(0.5);
		expect(calculate("100*50%")).toBe(50);
	});
	test("accepts x, decimal commas, functions and constants", () => {
		expect(calculate("3 x 4")).toBe(12);
		expect(calculate("3,5*2")).toBe(7);
		expect(calculate("0,1+0,2")).toBe(0.3);
		expect(calculate("raíz(16)+1")).toBe(5);
		expect(calculate("2(3+4)")).toBe(14);
		expect(calculate("2pi")).toBeCloseTo(6.28318, 4);
		expect(calculate("√9 − 1")).toBe(2);
		expect(calculate("2π")).toBeCloseTo(6.28318, 4);
	});
	test("ignores what is not a sum", () => {
		for (const text of ["", "2026", "spotify", "12*", "3 apps", "1/0", "a+b", "()", "steam 2"])
			expect(calculate(text)).toBeNull();
	});
	test("still answers while the last parenthesis is missing", () => {
		expect(calculate("(2+3")).toBe(5);
	});
});

describe("numbers", () => {
	test("separators", () => {
		expect(parseNumber("1.234,5")).toBe(1234.5);
		expect(parseNumber("1,234.5")).toBe(1234.5);
		expect(parseNumber("1.000.000")).toBe(1000000);
		expect(parseNumber("3,5")).toBe(3.5);
		expect(parseNumber("3.5")).toBe(3.5);
	});
	test("thousands as the user's country writes them", () => {
		expect(calculate("1.500 + 300", "es-BO")).toBe(1800);
		expect(calculate("20% de 15.000", "es-ES")).toBe(3000);
		expect(calculate("1.234.567,5 + 1", "es-BO")).toBe(1234568.5);
		expect(calculate("1,500 + 300", "en-US")).toBe(1800);
		expect(convertUnits("1.000 kg a t", "es-BO")?.result).toBe(1);
		// The other mark, or what can't be thousands, is still a decimal.
		expect(calculate("1,500 + 1", "es-BO")).toBe(2.5);
		expect(calculate("1.500 + 1", "es-MX")).toBe(2.5);
		expect(calculate("0.125 * 8", "es-BO")).toBe(1);
		expect(calculate("2.5 * 2", "es-BO")).toBe(5);
	});
});

describe("convertUnits", () => {
	test("converts between units of the same kind", () => {
		expect(convertUnits("10 km a millas")?.result).toBeCloseTo(6.21371, 4);
		expect(convertUnits("72 °F en °C")?.result).toBeCloseTo(22.2222, 3);
		expect(convertUnits("-10 c to f")?.result).toBe(14);
		expect(convertUnits("3 GB en MB")).toEqual({ value: 3, from: "GB", result: 3072, to: "MB" });
		expect(convertUnits("2,5 h a min")?.result).toBe(150);
		expect(convertUnits("14 days to weeks")?.to).toBe("wk");
	});
	test("knows the units and the words of the language of Windows", () => {
		expect(convertUnits("10 Kilometer in Meilen", "de-DE")?.result).toBeCloseTo(6.21371, 4);
		expect(convertUnits("2 heures en minutes", "fr-FR")?.result).toBe(120);
		expect(convertUnits("3 quilômetros para metros", "pt-BR")?.result).toBe(3000);
		expect(convertUnits("１０ ｋｍ to ｍ")?.result).toBe(10000);
		expect(calculate("１２＋３")).toBe(15);
		expect(calculate("5²")).toBe(25);
		expect(calculate("20% von 300")).toBe(60);
	});
	test("refuses mixed kinds and unknown units", () => {
		expect(convertUnits("10 km a kg")).toBeNull();
		expect(convertUnits("10 gatos a perros")).toBeNull();
		expect(convertUnits("10 km")).toBeNull();
	});
});

test("plain keeps every character in its place", () => {
	const text = "Reunión MAÑANA 🎉 ok";
	expect(plain(text)).toBe("reunion manana 🎉 ok");
	expect(plain(text).length).toBe(text.length);
	const others = "Łódź Đà Nẵng Tromsø Iğdır İzmir 카카오톡 微信 ライン";
	expect(plain(others)).toBe("lodz da nang tromso igdir izmir 카카오톡 微信 ライン");
	expect(plain(others).length).toBe(others.length);
});
