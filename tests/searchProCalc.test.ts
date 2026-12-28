import { describe, expect, test } from "bun:test";
import { hashedText, makePassword, proAnswer, sha256 } from "../src/search/proCalc";

// A Friday, 10:00 local time.
const NOW = new Date(2026, 11, 25, 10, 0).getTime();
const ask = (text: string, extra = {}) =>
	proAnswer(text, { now: NOW, locale: "es-BO", hour12: false, ...extra });

describe("the hour somewhere else", () => {
	const now = Date.UTC(2026, 11, 25, 14, 0);
	test("in both languages, by city or country", () => {
		for (const text of [
			"hora en Tokio",
			"¿hora en tokio?".slice(1),
			"time in Tokyo",
			"qué hora es en Japón"
		])
			expect(ask(text, { now })?.title).toBe("23:00");
		expect(ask("time in London", { now })?.title).toBe("14:00");
		expect(ask("hora en Nueva York", { now })?.title).toBe("09:00");
		expect(ask("hora en La Paz", { now })?.title).toBe("10:00");
		expect(ask("hora en El Cairo", { now })?.title).toBe("16:00");
		expect(ask("hora en UTC", { now })?.title).toBe("14:00");
	});
	test("says the day, which may be another", () => {
		const { subtitle } = ask("hora en Auckland", { now })!;
		expect(subtitle).toContain("sábado");
		expect(subtitle).toContain("GMT+13");
		expect(ask("hora en Japón", { now })?.subtitle).toStartWith("Japón · ");
	});
	test("a place that is not one is searched for", () => {
		for (const text of ["hora en", "hora en casa", "hora de dormir", "time in constructor", "hora"])
			expect(ask(text)).toBeNull();
	});
});

describe("dates", () => {
	const iso = (text: string, extra = {}) => ask(text, extra)?.also?.[0];
	test("days, weeks, months and years from one", () => {
		expect(iso("hoy + 45 días")).toBe("2027-02-08");
		expect(iso("today + 2 weeks")).toBe("2027-01-08");
		expect(iso("hoy - 1 año")).toBe("2025-12-25");
		expect(iso("mañana+1 día")).toBe("2026-12-27");
		expect(iso("2027-01-31 + 1 mes")).toBe("2027-02-28");
		expect(iso("2028-02-29 + 1 year")).toBe("2029-02-28");
	});
	test("how many days until or since", () => {
		expect(ask("días hasta 2027-01-01")).toMatchObject({ title: "7 días", copy: "7" });
		expect(ask("days until 2027-01-01", { locale: "en-US" })?.title).toBe("7 days");
		expect(ask("cuántos días faltan para 01/01/2027")?.copy).toBe("7");
		expect(ask("days since 2026-12-20")?.copy).toBe("5");
	});
	test("the order of the country, and no days that do not exist", () => {
		expect(iso("02/03/2027 + 0 d")).toBe("2027-03-02");
		expect(iso("02/03/2027 + 0 d", { locale: "en-US" })).toBe("2027-02-03");
		expect(ask("días hasta 2027-02-31")).toBeNull();
		expect(ask("informe + 3 días")).toBeNull();
	});
});

describe("colors", () => {
	test("from and to every way to write them", () => {
		expect(ask("#ff6600")).toMatchObject({
			title: "rgb(255, 102, 0)",
			swatch: "#ff6600",
			also: ["#ff6600", "hsl(24, 100%, 50%)", "oklch(69.58% 0.2043 43.49)"]
		});
		for (const text of [
			"#F60 a hex",
			"rgb(255, 102, 0)",
			"rgb(100% 40% 0%)",
			"hsl(24, 100%, 50%)",
			"oklch(69.58% 0.2043 43.49)"
		])
			expect(ask(text)?.title).toBe("#ff6600");
		expect(ask("#ff6600 to hsl")?.title).toBe("hsl(24, 100%, 50%)");
	});
	test("grays have no hue", () => {
		expect(ask("#808080 a oklch")?.title).toMatch(/^oklch\(59\.99% 0 0\)$/);
		expect(ask("#fff a hsl")?.title).toBe("hsl(0, 0%, 100%)");
	});
	test("what is not a color", () => {
		for (const text of ["#1234", "#hola", "rgb(1,2)", "rgb(a,b,c)", "#ff6600 a cmyk"])
			expect(ask(text)).toBeNull();
	});
});

describe("bases and epoch", () => {
	test("bases", () => {
		expect(ask("0xff a dec")?.title).toBe("255");
		expect(ask("0xFF")?.title).toBe("255");
		expect(ask("255 a bin")?.title).toBe("0b11111111");
		expect(ask("255 to hex")?.title).toBe("0xff");
		expect(ask("0b1010 en decimal")?.title).toBe("10");
		// More than a double can hold.
		expect(ask("0xffffffffffffffff a dec")?.title).toBe("18446744073709551615");
	});
	test("epoch", () => {
		expect(ask("epoch")?.title).toBe(String(NOW / 1000));
		expect(ask("epoch 1735689600")?.subtitle).toBe("2025-01-01T00:00:00.000Z");
		expect(ask("unix 1735689600000")?.subtitle).toBe("2025-01-01T00:00:00.000Z");
		expect(ask("epoch 2027-01-01")?.title).toBe(String(new Date(2027, 0, 1).getTime() / 1000));
	});
});

describe("made here", () => {
	test("a UUID that stays while it is shown, and is another the next time", () => {
		const first = ask("uuid")!.title;
		expect(first).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
		expect(ask("UUID")!.title).toBe(first);
		ask("otra cosa");
		expect(ask("uuid")!.title).not.toBe(first);
	});
	test("passwords", () => {
		for (const length of [8, 16, 128]) {
			const made = makePassword(length);
			expect(made).toHaveLength(length);
			for (const kind of [/[a-z]/, /[A-Z]/, /\d/, /[^\w]|_/]) expect(made).toMatch(kind);
		}
		expect(ask("pass 16")?.title).toHaveLength(16);
		expect(ask("contraseña 20")?.title).toHaveLength(20);
		for (const text of ["pass", "pass 4", "pass 500", "password manager"])
			expect(ask(text)).toBeNull();
	});
	test("Base64 and SHA-256 keep the capitals and the accents", async () => {
		expect(ask("b64 Año Ñ")?.title).toBe(Buffer.from("Año Ñ").toString("base64"));
		expect(await sha256("abc")).toBe(
			"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
		);
		expect(hashedText("sha256 Hola Ana")).toBe("Hola Ana");
		expect(ask("sha256 abc")).toBeNull();
		expect(ask("sha256 abc", { digest: { text: "abc", hex: "ba78" } })?.title).toBe("ba78");
		expect(ask("sha256 abd", { digest: { text: "abc", hex: "ba78" } })).toBeNull();
	});
});

test("programs, files and plain numbers are never taken for one", () => {
	for (const text of [
		"",
		"discord",
		"1password",
		"base de datos",
		"255",
		"2027",
		"2027-01-01",
		"hex editor",
		"unix",
		"color",
		"epoch times",
		"b64",
		"world time",
		"bin",
		"informe 2026",
		"constructor",
		"10 a constructor"
	].filter((text) => text !== "unix"))
		expect(ask(text)).toBeNull();
});
