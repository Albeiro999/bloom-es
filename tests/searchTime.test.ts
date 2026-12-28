import { describe, expect, test } from "bun:test";
import { askedWithoutTime, parseDuration, parseTimer, parseWhen } from "../src/search/time";

// A Friday, 15:30 local time.
const now = new Date(2026, 11, 25, 15, 30, 0);
const stamp = (d?: Date) =>
	d
		? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`
		: null;
const when = (text: string) => {
	const r = parseWhen(askedWithoutTime(text)?.text ?? "", now);
	return r ? [r.text, stamp(r.at)] : null;
};

describe("durations", () => {
	test("reads mixed units", () => {
		expect(parseDuration("10 min")).toBe(600);
		expect(parseDuration("1 h 30 min")).toBe(5400);
		expect(parseDuration("1h30")).toBe(5400);
		expect(parseDuration("1 hora y 15 minutos")).toBe(4500);
		expect(parseDuration("1,5 h")).toBe(5400);
		expect(parseDuration("media hora")).toBe(1800);
		expect(parseDuration("90 segundos")).toBe(90);
	});
	test("refuses the rest", () => {
		for (const text of ["", "10", "min", "10 gatos", "10 min tarde", "0 min"])
			expect(parseDuration(text)).toBeNull();
	});
	test("timers with or without a prefix", () => {
		expect(parseTimer("temporizador de 25 minutos")).toBe(1500);
		expect(parseTimer("timer 5m")).toBe(300);
		expect(parseTimer("en 20 min")).toBe(1200);
		expect(parseTimer("temporizador")).toBeNull();
	});
});

describe("reminders", () => {
	test("relative times", () => {
		expect(when("recuérdame sacar la pizza en 20 minutos")).toEqual([
			"sacar la pizza",
			"2026-12-25 15:50"
		]);
		expect(when("remind me to stretch in 1 hour")).toEqual(["stretch", "2026-12-25 16:30"]);
		expect(when("recordame en 1h30 llamar a Ana")).toEqual(["llamar a Ana", "2026-12-25 17:00"]);
	});
	test("clock times pick the next one to come", () => {
		expect(when("recuérdame llamar a Ana a las 6")).toEqual(["llamar a Ana", "2026-12-25 18:00"]);
		expect(when("recordar tomar agua a las 18:45")).toEqual(["tomar agua", "2026-12-25 18:45"]);
		expect(when("recuérdame dormir a las 11")).toEqual(["dormir", "2026-12-25 23:00"]);
		expect(when("recuérdame correr a las 7 am")).toEqual(["correr", "2026-12-26 7:00"]);
		expect(when("recuérdame almorzar a las 13")).toEqual(["almorzar", "2026-12-26 13:00"]);
		expect(when("recuérdame a las 6 a m correr")).toEqual(["correr", "2026-12-26 6:00"]);
		expect(when("recuérdame a las 6 a mamá llamarla")).toEqual([
			"a mamá llamarla",
			"2026-12-25 18:00"
		]);
	});
	test("days", () => {
		expect(when("recuérdame Reunión con Émile mañana a las 9")).toEqual([
			"Reunión con Émile",
			"2026-12-26 9:00"
		]);
		expect(when("recuérdame pagar internet mañana a las 3")).toEqual([
			"pagar internet",
			"2026-12-26 15:00"
		]);
		expect(when("recuérdame el lunes comprar pan")).toEqual(["comprar pan", "2026-12-28 9:00"]);
		expect(when("recuérdame el viernes a las 10 am ir al banco")).toEqual([
			"ir al banco",
			"2027-1-1 10:00"
		]);
		expect(when("recuérdame pasado mañana estudiar")).toEqual(["estudiar", "2026-12-27 9:00"]);
		expect(when("remind me the day after tomorrow to study")).toEqual(["study", "2026-12-27 9:00"]);
		expect(when("recuérdame el lunes que viene comprar pan")).toEqual([
			"comprar pan",
			"2026-12-28 9:00"
		]);
		// Today is Friday: said alone it still can be this one.
		expect(when("recuérdame el viernes a las 8 pm cenar")).toEqual(["cenar", "2026-12-25 20:00"]);
		for (const friday of ["el viernes que viene", "el viernes próximo", "el próximo viernes"])
			expect(when(`recuérdame ${friday} a las 8 pm cenar`)).toEqual(["cenar", "2027-1-1 20:00"]);
		expect(when("recuérdame a las 8 de la mañana regar las plantas")).toEqual([
			"regar las plantas",
			"2026-12-26 8:00"
		]);
	});
	test("needs a request and a time", () => {
		for (const text of [
			"llamar a Ana a las 6",
			"recuérdame llamar a Ana",
			"recuérdame",
			"recuerdame a las 99 algo"
		])
			expect(when(text)).toBeNull();
	});
	test("a reminder field needs no request", () => {
		expect(parseWhen("Dentista a las 17:15", now)?.text).toBe("Dentista");
	});
});
