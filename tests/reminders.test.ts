import { expect, test } from "bun:test";
import { setLocale } from "../src/i18n";
import {
	doneReminder,
	dueReminders,
	everyText,
	nextTime,
	putReminder,
	readDraft,
	readReminders,
	REMINDERS_MAX,
	remindersOn,
	snoozeReminder,
	startOfDay,
	suggestTimes
} from "../src/reminders";

const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();

test("reads only well-formed reminders, soonest first", () => {
	const raw = JSON.stringify([
		{ id: "b", text: "tarde", at: 20 },
		{ id: "a", text: "antes", at: 10, extra: 1 },
		{ id: "c", text: "  ", at: 5 },
		{ id: "d", text: "sin hora", at: null },
		null,
		7
	]);
	expect(readReminders(raw)).toEqual([
		{ id: "a", text: "antes", at: 10 },
		{ id: "b", text: "tarde", at: 20 }
	]);
	for (const bad of [null, "", "{", "{}", "3"]) expect(readReminders(bad)).toEqual([]);
});

test("reads how one repeats, and leaves out what it cannot follow", () => {
	const kept = (every: unknown) =>
		readReminders(JSON.stringify([{ id: "a", text: "a", at: 10, every }]))[0];
	for (const every of [
		"minutes 480",
		"days 15 8:00",
		"week 12345 8:00",
		"week 0 23:59",
		"week 0123456 8:00,14:00,20:00",
		"months 1 31 0:05",
		"months 12 5 9:00"
	])
		expect(kept(every)).toEqual({ id: "a", text: "a", at: 10, every });
	for (const every of [
		"minutes 0",
		"week 8:00",
		"week 7 8:00",
		"week 1 8:00,",
		"days 0 8:00",
		"months 1 32 8:00",
		"months 1 5 24:00",
		"months 5 8:00",
		"week 1 8:60",
		"daily",
		"",
		5,
		null
	])
		expect(kept(every)).toEqual({ id: "a", text: "a", at: 10 });
});

test("adding keeps the order and the same id replaces", () => {
	const list = putReminder(putReminder([], { id: "x", text: "uno", at: 50 }), {
		id: "y",
		text: "dos",
		at: 20
	});
	expect(list.map((r) => r.id)).toEqual(["y", "x"]);
	expect(putReminder(list, { id: "y", text: "dos", at: 90 }).map((r) => r.id)).toEqual(["x", "y"]);
	expect(dueReminders(list, 20).map((r) => r.id)).toEqual(["y"]);
});

test("groups by local day", () => {
	const list = readReminders(
		JSON.stringify([
			{ id: "a", text: "a", at: at(25, 0) },
			{ id: "b", text: "b", at: at(25, 23) },
			{ id: "c", text: "c", at: at(26, 0) }
		])
	);
	expect(remindersOn(list, new Date(2026, 11, 25, 12)).map((r) => r.id)).toEqual(["a", "b"]);
});

// A Saturday, 11:35 local time.
const now = new Date(2026, 11, 26, 11, 35);
const stamp = (at: number | null) => {
	if (at === null) return null;
	const d = new Date(at);
	const minutes = String(d.getMinutes()).padStart(2, "0");
	return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${minutes}`;
};
const read = (text: string, picked: number | null = null, when = now) => {
	const draft = readDraft(text, when, picked);
	return [draft.text, stamp(draft.at)];
};

test("a draft says what and when, with the first letter in capitals", () => {
	expect(read("llamar a Ana mañana a las 6")).toEqual(["Llamar a Ana", "2026-12-27 18:00"]);
	expect(read("Recuérdame que llame a Émile en 10 min")).toEqual([
		"Llame a Émile",
		"2026-12-26 11:45"
	]);
	expect(read("mañana, sacar la basura")).toEqual(["Sacar la basura", "2026-12-27 9:00"]);
	expect(read("a las 9 de la mañana regar")).toEqual(["Regar", "2026-12-27 9:00"]);
	expect(read("mañana a las 8")).toEqual(["", "2026-12-27 8:00"]);
	expect(read("comprar pan")).toEqual(["Comprar pan", null]);
	expect(read("comprar pan hoy")).toEqual(["Comprar pan", null]);
	expect(read("")).toEqual(["", null]);
});

test("reads dates", () => {
	const cases: Record<string, [string, string | null]> = {
		"pagar la luz el 5 de enero a las 10": ["Pagar la luz", "2027-1-5 10:00"],
		"cumpleaños de mamá 14 de marzo": ["Cumpleaños de mamá", "2027-3-14 9:00"],
		"renovar el pasaporte el 3 de febrero de 2028": ["Renovar el pasaporte", "2028-2-3 9:00"],
		"dentista el 28 a las 4": ["Dentista", "2026-12-28 16:00"],
		"vuelo el 5 de enero a las 5 am": ["Vuelo", "2027-1-5 5:00"],
		"vuelo en 3 días a las 5 a. m.": ["Vuelo", "2026-12-29 5:00"],
		"dentista el lunes 28 a las 4": ["Dentista", "2026-12-28 16:00"],
		"alquiler el 2": ["Alquiler", "2027-1-2 9:00"],
		"alquiler el día 31": ["Alquiler", "2026-12-31 9:00"],
		"examen el 7/1 a las 8:30": ["Examen", "2027-1-7 8:30"],
		"call mom on 1/7 at 5": ["Call mom", "2027-1-7 17:00"],
		"dentist on january 5th at 10": ["Dentist", "2027-1-5 10:00"],
		"rent 2 feb": ["Rent", "2027-2-2 9:00"],
		"revisar el contrato en 3 días": ["Revisar el contrato", "2026-12-29 9:00"],
		"volver a llamar en una semana a las 3": ["Volver a llamar", "2027-1-2 15:00"],
		"renew it in 2 months": ["Renew it", "2027-2-26 9:00"],
		"pagar la luz 30/12 a las 10": ["Pagar la luz", "2026-12-30 10:00"],
		"pay 12/30 at 10": ["Pay", "2026-12-30 10:00"],
		"recuérdame el 5/1/2027 a las 10 pagar la luz": ["Pagar la luz", "2027-1-5 10:00"],
		"pagar la luz el 05/01/27": ["Pagar la luz", "2027-1-5 9:00"],
		"remind me on 1/5/2027 at 10 to pay": ["Pay", "2027-1-5 10:00"],
		"dentista el martes que viene a las 10": ["Dentista", "2026-12-29 10:00"],
		"el martes próximo a las 10 ir al dentista": ["Ir al dentista", "2026-12-29 10:00"],
		"pasear el sábado que viene": ["Pasear", "2027-1-2 9:00"],
		"dentista el martes de la semana que viene a las 10": ["Dentista", "2026-12-29 10:00"],
		"la próxima semana el jueves a las 4 dentista": ["Dentista", "2026-12-31 16:00"],
		"pagar la luz el 5 del mes que viene": ["Pagar la luz", "2027-1-5 9:00"],
		"renovar el seguro el mes que viene": ["Renovar el seguro", "2027-1-26 9:00"],
		"saludar el primero de enero": ["Saludar", "2027-1-1 9:00"],
		// What is part of the name is not when.
		"pagar la factura del 30/11 mañana a las 10": [
			"Pagar la factura del 30/11",
			"2026-12-27 10:00"
		],
		"entregar el informe del mes que viene mañana": [
			"Entregar el informe del mes que viene",
			"2026-12-27 9:00"
		],
		"entregar el informe de la próxima semana mañana": [
			"Entregar el informe de la próxima semana",
			"2026-12-27 9:00"
		],
		"estudiar para el examen del viernes el jueves a las 5": [
			"Estudiar para el examen del viernes",
			"2026-12-31 17:00"
		]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text)]).toEqual([text, ...expected]);
});

test("a date with a year needs no «el», in the order of the language", async () => {
	await setLocale("es");
	expect(read("pagar 5/1/2027 a las 10")).toEqual(["Pagar", "2027-1-5 10:00"]);
	await setLocale("en");
	expect(read("pay 5/1/2027 at 10")).toEqual(["Pay", "2027-5-1 10:00"]);
});

test("a date that is over or never comes asks for another", () => {
	for (const text of [
		"el 5/1/2026 a las 10 pagar",
		"el 5 de enero de 2026 a las 10 pagar",
		"el 30 de febrero a las 10 pagar",
		"el 29/2/2027 a las 10 pagar",
		"el 45/60 a las 10 pagar"
	])
		expect([text, ...read(text)]).toEqual([text, "Pagar", null]);
});

test("a number alone is not a date", () => {
	expect(read("ver el 3 de la serie mañana")).toEqual(["Ver el 3 de la serie", "2026-12-27 9:00"]);
	expect(read("comprar 1/2 kilo de pan mañana")).toEqual([
		"Comprar 1/2 kilo de pan",
		"2026-12-27 9:00"
	]);
	expect(read("atender 24/7 mañana")).toEqual(["Atender 24/7", "2026-12-27 9:00"]);
	expect(read("comprar una llave 13/16 mañana")).toEqual([
		"Comprar una llave 13/16",
		"2026-12-27 9:00"
	]);
	expect(read("el lunes 5 pm gimnasio")).toEqual(["Gimnasio", "2026-12-28 17:00"]);
	expect(read("el lunes 5 p m gimnasio")).toEqual(["Gimnasio", "2026-12-28 17:00"]);
	expect(read("pago el 30 de febrero")[1]).toBeNull();
});

test("reads parts of the day", () => {
	const cases: Record<string, [string, string | null]> = {
		"llamar a Ana mañana por la tarde": ["Llamar a Ana", "2026-12-27 15:00"],
		"cenar el viernes en la noche": ["Cenar", "2027-1-1 21:00"],
		"cenar mañana a las 8 por la noche": ["Cenar", "2026-12-27 20:00"],
		"esta noche a las 9 ver el partido": ["Ver el partido", "2026-12-26 21:00"],
		"sacar la ropa esta tarde": ["Sacar la ropa", "2026-12-26 15:00"],
		"correr por la mañana": ["Correr", "2026-12-27 9:00"],
		"almorzar con Leo al mediodía": ["Almorzar con Leo", "2026-12-26 12:00"],
		"lunch on monday at noon": ["Lunch", "2026-12-28 12:00"],
		"call Ana tomorrow afternoon": ["Call Ana", "2026-12-27 15:00"],
		"movie friday night": ["Movie", "2027-1-1 21:00"],
		"take the pills tonight": ["Take the pills", "2026-12-26 21:00"],
		"brindar a las 12 de la noche": ["Brindar", "2026-12-27 0:00"],
		"brindar a las 12:30 de la noche": ["Brindar", "2026-12-27 0:30"],
		"brindar a las 12 y media de la noche": ["Brindar", "2026-12-27 0:30"],
		"brindar esta noche a las 12:30": ["Brindar", "2026-12-27 0:30"],
		"brindar mañana a las 12:30 de la noche": ["Brindar", "2026-12-28 0:30"],
		"sleep tonight at 12": ["Sleep", "2026-12-27 0:00"],
		"almorzar a las 12:30 del mediodía": ["Almorzar", "2026-12-26 12:30"],
		"correr a las 8 por la mañana": ["Correr", "2026-12-27 8:00"],
		"ir a la noche de museos el 9 de mayo": ["Ir a la noche de museos", "2027-5-9 9:00"],
		"cenar con Leo el sábado a las 8 por la noche": ["Cenar con Leo", "2026-12-26 20:00"],
		"correr el sábado a las 6 por la mañana": ["Correr", "2027-1-2 6:00"],
		"salir esta noche a la 1": ["Salir", "2026-12-27 1:00"],
		"salir mañana por la noche a la 1": ["Salir", "2026-12-28 1:00"],
		"llamar para las 12:30 de la noche": ["Llamar", "2026-12-27 0:30"]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text)]).toEqual([text, ...expected]);
});

test("reads times the way they are said", () => {
	const cases: Record<string, [string, string | null]> = {
		"recoger a Leo a las 3 y media": ["Recoger a Leo", "2026-12-26 15:30"],
		"llamar a las 6 menos cuarto": ["Llamar", "2026-12-26 17:45"],
		"cenar a las ocho y cuarto": ["Cenar", "2026-12-26 20:15"],
		"almorzar a la una": ["Almorzar", "2026-12-26 13:00"],
		"partido a las 20hs": ["Partido", "2026-12-26 20:00"],
		"apagar el horno en una hora y media": ["Apagar el horno", "2026-12-26 13:05"],
		"apagar el horno en quince minutos": ["Apagar el horno", "2026-12-26 11:50"],
		"call back in two weeks": ["Call back", "2027-1-9 9:00"],
		"escribirle la próxima semana": ["Escribirle", "2026-12-28 9:00"],
		"reunión mañana a las 10 p. m.": ["Reunión", "2026-12-27 22:00"],
		"vuelo mañana a las 4 de la madrugada": ["Vuelo", "2026-12-27 4:00"],
		"almorzar mañana a las 12 del mediodía": ["Almorzar", "2026-12-27 12:00"],
		"cenar mañana 9 de la noche": ["Cenar", "2026-12-27 21:00"],
		"tren mañana 05:30": ["Tren", "2026-12-27 5:30"],
		"entregar el informe para el lunes": ["Entregar el informe", "2026-12-28 9:00"],
		"entregar el informe antes del lunes": ["Entregar el informe", "2026-12-28 9:00"],
		"pasear el sábado por la mañana": ["Pasear", "2027-1-2 9:00"],
		"pasear el sábado": ["Pasear", "2027-1-2 9:00"],
		"hablar en una reunión mañana": ["Hablar en una reunión", "2026-12-27 9:00"],
		"preguntar para": ["Preguntar para", null],
		"correr a las 6 a m": ["Correr", "2026-12-27 6:00"],
		"a las 6 a mamá llamarla": ["A mamá llamarla", "2026-12-26 18:00"],
		"salir en 2 h y media": ["Salir", "2026-12-26 14:05"],
		"salir en hora y media": ["Salir", "2026-12-26 13:05"],
		"call in an hour and a half": ["Call", "2026-12-26 13:05"],
		"call at 5 o'clock": ["Call", "2026-12-26 17:00"],
		"llamar a las 6 en punto": ["Llamar", "2026-12-26 18:00"],
		"llamar a las 6 y veinte": ["Llamar", "2026-12-26 18:20"],
		"almorzar mañana a las 12 de la mañana": ["Almorzar", "2026-12-27 12:00"],
		"sacar la pizza en treinta minutos": ["Sacar la pizza", "2026-12-26 12:05"]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text)]).toEqual([text, ...expected]);
});

test("an hour of today already gone asks for another", () => {
	const afternoon = new Date(2026, 11, 26, 15, 10);
	const night = new Date(2026, 11, 26, 22, 30);
	for (const [text, when] of [
		["hoy a las 14 llamar", afternoon],
		["hoy a las 9 am llamar", afternoon],
		["hoy sábado a las 9 am llamar", afternoon],
		["hoy al mediodía llamar", afternoon],
		["llamar esta tarde a las 3", afternoon],
		["llamar esta noche a las 9", night],
		["hoy a las 8 de la noche llamar", night],
		["hoy en la noche llamar", night]
	] as const)
		expect([text, ...read(text, null, when)]).toEqual([text, "Llamar", null]);
	expect(read("hoy a las 9 llamar", null, afternoon)).toEqual(["Llamar", "2026-12-26 21:00"]);
	expect(read("brindar hoy a las 12 de la noche", null, night)).toEqual([
		"Brindar",
		"2026-12-27 0:00"
	]);
	expect(read("salir esta noche a la 1", null, night)).toEqual(["Salir", "2026-12-27 1:00"]);
	expect(read("comprar pan hoy", null, new Date(2026, 11, 26, 7, 30))).toEqual([
		"Comprar pan",
		"2026-12-26 9:00"
	]);
	// Today's day of the week is the next one.
	expect(read("el sábado a las 9 correr", null, afternoon)).toEqual(["Correr", "2027-1-2 9:00"]);
	// Just past midnight, half past twelve is of this same night.
	expect(read("dormir a las 12:30 de la noche", null, new Date(2026, 11, 26, 0, 10))).toEqual([
		"Dormir",
		"2026-12-26 0:30"
	]);
});

test("reads what repeats", () => {
	const cases: Record<string, [string, string | null, string?]> = {
		"todos los días a las 8 tomar la pastilla": [
			"Tomar la pastilla",
			"2026-12-27 8:00",
			"week 0123456 8:00"
		],
		"tomar la pastilla cada día": ["Tomar la pastilla", "2026-12-27 9:00", "week 0123456 9:00"],
		"correr a diario a las 6 am": ["Correr", "2026-12-27 6:00", "week 0123456 6:00"],
		"leer todas las noches": ["Leer", "2026-12-26 21:00", "week 0123456 21:00"],
		"take the pill every day at 8": ["Take the pill", "2026-12-27 8:00", "week 0123456 8:00"],
		"take the pill daily at 1 pm": ["Take the pill", "2026-12-26 13:00", "week 0123456 13:00"],
		"de lunes a viernes a las 7 gimnasio": ["Gimnasio", "2026-12-28 7:00", "week 12345 7:00"],
		"todos los días de lunes a sábado a las 7 abrir": [
			"Abrir",
			"2026-12-28 7:00",
			"week 123456 7:00"
		],
		"gimnasio entre semana a las 7": ["Gimnasio", "2026-12-28 7:00", "week 12345 7:00"],
		"todos los días hábiles a las 9 fichar": ["Fichar", "2026-12-28 9:00", "week 12345 9:00"],
		"gym on weekdays at 7": ["Gym", "2026-12-28 7:00", "week 12345 7:00"],
		"cada lunes a las 8 sacar la basura": ["Sacar la basura", "2026-12-28 8:00", "week 1 8:00"],
		"todos los lunes a las 8 sacar la basura": [
			"Sacar la basura",
			"2026-12-28 8:00",
			"week 1 8:00"
		],
		"sacar la basura los martes y viernes a las 8 de la noche": [
			"Sacar la basura",
			"2026-12-29 20:00",
			"week 25 20:00"
		],
		"cada sábado a las 9 fútbol": ["Fútbol", "2027-1-2 9:00", "week 6 9:00"],
		"call mom on mondays at 6": ["Call mom", "2026-12-28 18:00", "week 1 18:00"],
		"every monday at 9 call": ["Call", "2026-12-28 9:00", "week 1 9:00"],
		"los fines de semana a las 10 pasear": ["Pasear", "2026-12-27 10:00", "week 06 10:00"],
		"cada semana llamar a mamá": ["Llamar a mamá", "2027-1-2 9:00", "week 6 9:00"],
		"todos los meses el 5 pagar el alquiler": [
			"Pagar el alquiler",
			"2027-1-5 9:00",
			"months 1 5 9:00"
		],
		"pagar el alquiler el 5 de cada mes a las 10": [
			"Pagar el alquiler",
			"2027-1-5 10:00",
			"months 1 5 10:00"
		],
		"cada mes pagar la luz": ["Pagar la luz", "2027-1-26 9:00", "months 1 26 9:00"],
		"pay rent every month on the 1st": ["Pay rent", "2027-1-1 9:00", "months 1 1 9:00"],
		"cada 8 horas tomar 2 pastillas": ["Tomar 2 pastillas", "2026-12-26 19:35", "minutes 480"],
		"tomar la pastilla cada ocho horas desde las 8": [
			"Tomar la pastilla",
			"2026-12-26 20:00",
			"minutes 480"
		],
		"cada 30 minutos levantarse": ["Levantarse", "2026-12-26 12:05", "minutes 30"],
		"cada hora y media levantarse": ["Levantarse", "2026-12-26 13:05", "minutes 90"],
		"take the pill every 8 hours": ["Take the pill", "2026-12-26 19:35", "minutes 480"],
		// The night of a Friday ends on Saturday.
		"los viernes a medianoche copia": ["Copia", "2027-1-2 0:00", "week 6 0:00"],
		// It starts when it says, and what would end it stays in the text.
		"tomar agua todos los días desde el lunes": [
			"Tomar agua",
			"2026-12-28 9:00",
			"week 0123456 9:00"
		],
		"cada 8 horas tomar la pastilla hasta el viernes": [
			"Tomar la pastilla hasta el viernes",
			"2026-12-26 19:35",
			"minutes 480"
		],
		"dar a cada uno su parte mañana": ["Dar a cada uno su parte", "2026-12-27 9:00"],
		"cada vez que llueva, cerrar la ventana": ["Cada vez que llueva, cerrar la ventana", null],
		"cada 15 días a las 8 regar": ["Regar", "2027-1-10 8:00", "days 15 8:00"],
		"cada dos semanas el lunes a las 9 reunión": ["Reunión", "2026-12-28 9:00", "days 14 9:00"],
		"día por medio a las 7 correr": ["Correr", "2026-12-28 7:00", "days 2 7:00"],
		"cada 3 meses pagar el seguro": ["Pagar el seguro", "2027-3-26 9:00", "months 3 26 9:00"],
		"cada año el 5 de marzo saludar a Ana": ["Saludar a Ana", "2027-3-5 9:00", "months 12 5 9:00"],
		"cumpleaños de Ana el 5 de marzo de cada año": [
			"Cumpleaños de Ana",
			"2027-3-5 9:00",
			"months 12 5 9:00"
		],
		"call Ana every year on march 5": ["Call Ana", "2027-3-5 9:00", "months 12 5 9:00"],
		"todos los días a las ocho y media y a las veinte tomar la pastilla": [
			"Tomar la pastilla",
			"2026-12-26 20:00",
			"week 0123456 8:30,20:00"
		],
		"tomar la pastilla todos los días a las 8, a las 14 y a las 20": [
			"Tomar la pastilla",
			"2026-12-26 14:00",
			"week 0123456 8:00,14:00,20:00"
		],
		"take the pill every day at 8 am and at 8 pm": [
			"Take the pill",
			"2026-12-26 20:00",
			"week 0123456 8:00,20:00"
		],
		// A day in the rest of the text does not undo the series.
		"todos los días tomar el antibiótico hasta el viernes": [
			"Tomar el antibiótico hasta el viernes",
			"2026-12-27 9:00",
			"week 0123456 9:00"
		],
		"todos los días anotar los gastos en una planilla": [
			"Anotar los gastos en una planilla",
			"2026-12-27 9:00",
			"week 0123456 9:00"
		],
		"cada 8 horas desde las 8 de la mañana tomar el antibiótico": [
			"Tomar el antibiótico",
			"2026-12-26 16:00",
			"minutes 480"
		],
		"a las 8 de cada día tomar la pastilla": [
			"Tomar la pastilla",
			"2026-12-27 8:00",
			"week 0123456 8:00"
		],
		// Names, not series.
		"confirmar la clase de los sábados mañana a las 9": [
			"Confirmar la clase de los sábados",
			"2026-12-27 9:00"
		],
		"leer el informe de cada año mañana": ["Leer el informe de cada año", "2026-12-27 9:00"],
		"pagar en 5 días hábiles a las 10": ["Pagar", "2027-1-1 10:00"]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text), readDraft(text, now).every]).toEqual([
			text,
			expected[0],
			expected[1],
			expected[2]
		]);
});

test("the day picked in the calendar is where a series starts", () => {
	const tuesday = startOfDay(new Date(2026, 11, 29));
	expect(read("todos los días a las 8 correr", tuesday)).toEqual(["Correr", "2026-12-29 8:00"]);
	expect(readDraft("cada mes pagar", now, tuesday).every).toBe("months 1 29 9:00");
	expect(read("cada 15 días a las 8 regar", tuesday)).toEqual(["Regar", "2026-12-29 8:00"]);
	// Unless it says its own days.
	expect(read("los lunes a las 8 correr", tuesday)).toEqual(["Correr", "2026-12-28 8:00"]);
});

test("a series always goes on to a date still to come", () => {
	const next = (every: string, from: Date, when = from) =>
		stamp(nextTime({ at: from.getTime(), every }, when.getTime()));
	const monday = new Date(2026, 11, 28, 8);
	expect(next("week 0123456 8:00", monday)).toBe("2026-12-29 8:00");
	expect(next("week 1 8:00", monday)).toBe("2027-1-4 8:00");
	expect(next("week 12345 8:00", new Date(2027, 0, 1, 8))).toBe("2027-1-4 8:00");
	// Done before its time, it skips that one.
	expect(next("week 0123456 8:00", monday, new Date(2026, 11, 28, 7, 50))).toBe("2026-12-29 8:00");
	// After some days with the PC off, only the next one.
	expect(next("week 0123456 8:00", monday, new Date(2027, 0, 7, 10))).toBe("2027-1-8 8:00");
	expect(next("minutes 480", monday, new Date(2027, 0, 7, 10))).toBe("2027-1-7 16:00");
	expect(next("minutes 480", monday)).toBe("2026-12-28 16:00");
	// A short month takes its last day and the next one is not moved.
	expect(next("months 1 31 9:00", new Date(2027, 0, 31, 9))).toBe("2027-2-28 9:00");
	expect(next("months 1 31 9:00", new Date(2027, 1, 28, 9))).toBe("2027-3-31 9:00");
	expect(next("months 1 31 9:00", new Date(2027, 2, 31, 9))).toBe("2027-4-30 9:00");
	expect(next("months 1 29 9:00", new Date(2028, 0, 29, 9))).toBe("2028-2-29 9:00");
	// Every so many days, months or years, counted from the last one.
	expect(next("days 15 8:00", monday)).toBe("2027-1-12 8:00");
	expect(next("days 15 8:00", monday, new Date(2027, 1, 1))).toBe("2027-2-11 8:00");
	expect(next("months 3 28 8:00", monday, new Date(2027, 2, 28, 8))).toBe("2027-6-28 8:00");
	expect(next("months 12 5 9:00", new Date(2027, 2, 5, 9), new Date(2029, 5, 1))).toBe(
		"2030-3-5 9:00"
	);
	expect(next("months 12 29 9:00", new Date(2028, 1, 29, 9))).toBe("2029-2-28 9:00");
	// Several times a day.
	const pills = "week 0123456 8:00,14:00,20:00";
	expect(next(pills, monday)).toBe("2026-12-28 14:00");
	expect(next(pills, new Date(2026, 11, 28, 20))).toBe("2026-12-29 8:00");
	expect(next("daily", monday)).toBe("NaN-NaN-NaN NaN:NaN");
	expect(read("pagar el 31 de cada mes", null, new Date(2026, 10, 10))).toEqual([
		"Pagar",
		"2026-11-30 9:00"
	]);
});

test("the change of clocks does not move a series", () => {
	process.env.TZ = "America/New_York";
	try {
		// At 2:00 of 14 March 2027 it is already 3:00.
		const every = "week 0123456 2:30";
		const days = [new Date(2027, 2, 13, 2, 30).getTime()];
		for (let i = 0; i < 2; i++) days.push(nextTime({ at: days[i], every }, days[i]));
		expect(days.map(stamp)).toEqual(["2027-3-13 2:30", "2027-3-14 3:30", "2027-3-15 2:30"]);
	} finally {
		process.env.TZ = "Etc/UTC";
	}
});

test("done moves a series on and ends the rest", () => {
	const once = { id: "a", text: "a", at: at(26, 8) };
	const daily = { id: "b", text: "b", at: at(26, 9), every: "week 0123456 9:00" };
	const list = [once, daily];
	expect(doneReminder(list, once, now.getTime())).toEqual([daily]);
	const moved = { ...daily, at: at(27, 9) };
	expect(doneReminder(list, daily, now.getTime())).toEqual([once, moved]);
	// Told twice, as when it is ticked while the notch closes, it moves once.
	expect(doneReminder([once, moved], daily, now.getTime())).toEqual([once, moved]);
});

test("putting off one of a series leaves the series as it was", () => {
	const daily = { id: "b", text: "b", at: at(26, 9), every: "week 0123456 9:00" };
	const later = now.getTime() + 10 * 60_000;
	const list = snoozeReminder([daily], daily, 10, now.getTime());
	expect(list).toEqual([
		{ id: expect.any(String), text: "b", at: later },
		{ ...daily, at: at(27, 9) }
	]);
	expect(list[0].id).not.toBe("b");
	const once = { id: "a", text: "a", at: at(26, 8) };
	expect(snoozeReminder([once], once, 10, now.getTime())).toEqual([{ ...once, at: later }]);
	// With no room for one more, none is lost.
	const full = Array.from({ length: REMINDERS_MAX }, (_, i) => ({ ...daily, id: String(i) }));
	expect(snoozeReminder(full, full[0], 10, now.getTime())).toHaveLength(REMINDERS_MAX);
});

test("a series left untouched rings again at its next time", () => {
	const pill = (day: number, every = "week 0123456 8:00,20:00") => ({
		id: "a",
		text: "a",
		at: at(day, 8),
		every
	});
	const due = (one: Parameters<typeof putReminder>[1], time: number) =>
		dueReminders([one], time).map((item) => stamp(item.at));
	expect(due(pill(26), at(26, 7))).toEqual([]);
	expect(due(pill(26), at(26, 12))).toEqual(["2026-12-26 8:00"]);
	expect(due(pill(26), at(26, 20))).toEqual(["2026-12-26 20:00"]);
	expect(due(pill(26, "minutes 480"), at(26, 17))).toEqual(["2026-12-26 16:00"]);
	// After days with the PC off it shows once, for the last one of today.
	expect(due(pill(20), at(26, 21))).toEqual(["2026-12-26 20:00"]);
	expect(due({ id: "b", text: "b", at: at(20, 8) }, at(26, 21))).toEqual(["2026-12-20 8:00"]);
	// One left there does not hide the next to come.
	const meeting = { id: "c", text: "c", at: at(26, 16) };
	expect(dueReminders([pill(26, "week 6 8:00"), meeting], at(26, 16))[0].id).toBe("c");
	// Done once, both of them are.
	const [last] = dueReminders([pill(26)], at(26, 21));
	const left = doneReminder([pill(26)], last, at(26, 21));
	expect(left.map((item) => stamp(item.at))).toEqual(["2026-12-27 8:00"]);
});

test("reads it the way people type it", async () => {
	const cases: Record<string, [string, string | null, string?]> = {
		"pastilla a las 8am y 8pm todos los días": [
			"Pastilla",
			"2026-12-26 20:00",
			"week 0123456 8:00,20:00"
		],
		"pastilla todos los días a las 8 y 20": [
			"Pastilla",
			"2026-12-26 20:00",
			"week 0123456 8:00,20:00"
		],
		"pastilla todos los días a las 8 y media": ["Pastilla", "2026-12-27 8:30", "week 0123456 8:30"],
		"pastilla todas las mañanas y todas las noches": [
			"Pastilla",
			"2026-12-26 21:00",
			"week 0123456 9:00,21:00"
		],
		"pastilla todos los días 8hs y 20hs": [
			"Pastilla",
			"2026-12-26 20:00",
			"week 0123456 8:00,20:00"
		],
		"gimnasio lunes, miércoles y viernes a las 7": ["Gimnasio", "2026-12-28 7:00", "week 135 7:00"],
		"cumple de papá cada 3 de agosto": ["Cumple de papá", "2027-8-3 9:00", "months 12 3 9:00"],
		// Every other Friday: fifteen days later it is a Saturday.
		"cobrar cada 15 días los viernes": ["Cobrar", "2027-1-1 9:00", "days 14 9:00"],
		"reunión mañana 15hs": ["Reunión", "2026-12-27 15:00"],
		"turno médico martes 8:30 hs": ["Turno médico", "2026-12-29 8:30"],
		"dormir 8 hs": ["Dormir 8 hs", null],
		"dentista 5/1 a las 10": ["Dentista", "2027-1-5 10:00"],
		"tomar 1/2 a las 8": ["Tomar 1/2", "2026-12-26 20:00"],
		"examen final 15-02-2027 a las 9": ["Examen final", "2027-2-15 9:00"],
		"despertarme mañana a las 6": ["Despertarme", "2026-12-27 6:00"],
		"cena mañana de noche": ["Cena", "2026-12-27 21:00"],
		"reunión de 3 a 4 pm": ["Reunión de 3 a 4 pm", "2026-12-26 15:00"],
		// With another day in the text, these are part of the name.
		"mandar el informe del 15 de enero el lunes a las 9": [
			"Mandar el informe del 15 de enero",
			"2026-12-28 9:00"
		],
		"ir a la avenida 6 de agosto a las 5": ["Ir a la avenida 6 de agosto", "2026-12-26 17:00"]
	};
	await setLocale("es");
	for (const [text, [label, when, every]] of Object.entries(cases))
		expect([text, ...read(text), readDraft(text, now).every]).toEqual([text, label, when, every]);
	await setLocale("en");
	expect(read("dentist 1/5 at 3:30")).toEqual(["Dentist", "2027-1-5 15:30"]);
	expect(read("call Dom at 5")).toEqual(["Call Dom", "2026-12-26 17:00"]);
	expect(read("shop open 9 to 5pm call at 3")).toEqual([
		"Shop open 9 to 5pm call",
		"2026-12-26 15:00"
	]);
	await setLocale("es");
});

test("the number after «todos los días» is the hour, and the day only for what is monthly", () => {
	const daily = (times: string) => `week 0123456 ${times}`;
	const cases: Record<string, [string, string | null, string?]> = {
		"pastilla todos los días 8 y media": ["Pastilla", "2026-12-27 8:30", daily("8:30")],
		"pastilla cada día 8, 14 y 20 hs": ["Pastilla", "2026-12-26 14:00", daily("8:00,14:00,20:00")],
		"pastilla todos los días 8": ["Pastilla", "2026-12-27 8:00", daily("8:00")],
		"omeprazol todos los días 1 en ayunas": [
			"Omeprazol 1 en ayunas",
			"2026-12-27 9:00",
			daily("9:00")
		],
		"estudiar todos los días 2 hs": ["Estudiar 2 hs", "2026-12-27 9:00", daily("9:00")],
		"cada día 5 pagar el alquiler": ["Pagar el alquiler", "2027-1-5 9:00", "months 1 5 9:00"],
		"pagar la luz todos los días 10": ["Pagar la luz", "2027-1-10 9:00", "months 1 10 9:00"],
		"hipoteca todos los días 8": ["Hipoteca", "2027-1-8 9:00", "months 1 8 9:00"],
		"gimnasio lunes y miércoles 19": ["Gimnasio", "2026-12-28 19:00", "week 13 19:00"]
	};
	for (const [text, [label, when, every]] of Object.entries(cases))
		expect([text, ...read(text), readDraft(text, now).every]).toEqual([text, label, when, every]);
});

test("an hour said in full wins over the others of the text", () => {
	const cases: Record<string, [string, string | null]> = {
		"vuelo 22:30hs salir a las 19": ["Vuelo 22:30hs salir", "2026-12-26 19:00"],
		"el banco abre de 9 a 16hs ir mañana a las 10": [
			"El banco abre de 9 a 16hs ir",
			"2026-12-27 10:00"
		],
		// A range starts in the half its end says.
		"turno de 6 a 14hs mañana": ["Turno de 6 a 14hs", "2026-12-27 6:00"],
		"reunión de 11 a 1 pm": ["Reunión de 11 a 1 pm", "2026-12-27 11:00"],
		"cine de 10 a 12 de la noche": ["Cine de 10 a 12 de la noche", "2026-12-26 22:00"],
		"cena hoy noche 10hs": ["Cena", "2026-12-26 22:00"],
		// What is not read stays as it was typed.
		"pastilla a las 8hs, 14hs y 20hs": ["Pastilla, 14hs y 20hs", "2026-12-26 20:00"],
		"cena viernes 24hs": ["Cena", "2027-1-2 0:00"],
		"ayuno 16 hs": ["Ayuno 16 hs", null]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text)]).toEqual([text, ...expected]);
	const night = new Date(2026, 11, 26, 21, 30);
	expect(read("hoy 10hs dentista", null, night)).toEqual(["Dentista", null]);
});

test("numbers with a slash or a dash that are not dates stay in the name", () => {
	const cases: Record<string, [string, string | null]> = {
		"dosis 2/3 a las 10": ["Dosis 2/3", "2026-12-26 22:00"],
		"camiseta talle 10/12 a las 5": ["Camiseta talle 10/12", "2026-12-26 17:00"],
		"presión 12/8 a las 9": ["Presión 12/8", "2026-12-26 21:00"],
		"vacuna 5/1 a las 10": ["Vacuna", "2027-1-5 10:00"],
		"boda 10/7 a las 18": ["Boda", "2027-7-10 18:00"],
		"vence el dni 28-12-2036": ["Vence el dni", "2036-12-28 9:00"],
		"llamar al 22-33-4455 mañana": ["Llamar al 22-33-4455", "2026-12-27 9:00"],
		"expediente 2024-10-3 revisar a las 4": ["Expediente 2024-10-3 revisar", "2026-12-26 16:00"],
		"turno 2027-01-05 a las 10": ["Turno", "2027-1-5 10:00"]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text)]).toEqual([text, ...expected]);
});

test("amounts are not times", () => {
	const cases: Record<string, [string, string]> = {
		"pagar mañana 20.50 a Pedro": ["Pagar 20.50 a Pedro", "2026-12-27 9:00"],
		"pagar el viernes 20 mil pesos": ["Pagar 20 mil pesos", "2027-1-1 9:00"],
		"comprar viernes 2 kg de asado": ["Comprar 2 kg de asado", "2027-1-1 9:00"],
		"reunión el lunes 30 min": ["Reunión 30 min", "2026-12-28 9:00"],
		"publicar viernes 4.0": ["Publicar 4.0", "2027-1-1 9:00"],
		"cena viernes 20.30": ["Cena", "2027-1-1 20:30"]
	};
	for (const [text, expected] of Object.entries(cases))
		expect([text, ...read(text)]).toEqual([text, ...expected]);
});

test("reads the days of the week cut short, and with a number", () => {
	const cases: Record<string, [string, string | null, string?]> = {
		"turno jue 19hs": ["Turno", "2026-12-31 19:00"],
		"yoga mar 9.30": ["Yoga", "2026-12-29 9:30"],
		"ver el mar a las 7": ["Ver el mar", "2026-12-26 19:00"],
		"viaje al mar sábado 8hs": ["Viaje al mar", "2027-1-2 8:00"],
		"llamar a Dom a las 9": ["Llamar a Dom", "2026-12-26 21:00"],
		"ensayo mar y jue 20hs": ["Ensayo", "2026-12-29 20:00", "week 24 20:00"],
		"basura lun a sáb 20hs": ["Basura", "2026-12-26 20:00", "week 123456 20:00"],
		// The hour, when that Sunday is not an 11th.
		"misa domingo 11": ["Misa", "2026-12-27 11:00"],
		"ensayo sábado 10 y media": ["Ensayo", "2027-1-2 10:30"],
		"fútbol sáb 9 y media": ["Fútbol", "2027-1-2 9:30"],
		"plomero jueves 9 a 12": ["Plomero 9 a 12", "2026-12-31 9:00"],
		"dentista viernes 8": ["Dentista", "2027-1-8 9:00"],
		"almuerzo viernes 1 con Ana": ["Almuerzo con Ana", "2027-1-1 9:00"],
		"torneo sáb 2 y dom 3": ["Torneo sáb 2 y dom 3", "2027-1-2 9:00"],
		"cena viernes 17 a las 21": ["Cena", null],
		"comprar el lunes 2 kilos de pan": ["Comprar 2 kilos de pan", "2026-12-28 9:00"],
		"viaje del viernes 8 al domingo 10": ["Viaje del viernes 8 al domingo 10", "2027-1-8 9:00"],
		"cine sábado 20 o domingo 18": ["Cine sábado 20 o domingo 18", null],
		// Two series do not fit in one.
		"clase los lunes 14hs y miércoles 16hs": ["Clase los lunes 14hs y miércoles 16hs", null]
	};
	for (const [text, [label, when, every]] of Object.entries(cases))
		expect([text, ...read(text), readDraft(text, now).every]).toEqual([text, label, when, every]);
});

test("says how it repeats", async () => {
	const cases: Record<string, [string, string]> = {
		"week 0123456 8:00": ["Todos los días", "Every day"],
		"week 12345 8:00": ["De lunes a viernes", "Monday to Friday"],
		"week 1 8:00": ["Cada lunes", "Every Monday"],
		"week 06 8:00": ["sáb, dom", "Sat, Sun"],
		"week 135 8:00": ["lun, mié, vie", "Mon, Wed, Fri"],
		"months 1 5 8:00": ["El 5 de cada mes", "Day 5 of each month"],
		"months 12 5 8:00": ["El 5 de marzo de cada año", "Every year on March 5"],
		"months 24 5 8:00": ["Cada 2 años", "Every 2 years"],
		"months 3 5 8:00": ["Cada 3 meses", "Every 3 months"],
		"days 14 8:00": ["Cada 2 semanas", "Every 2 weeks"],
		"days 15 8:00": ["Cada 15 días", "Every 15 days"],
		"minutes 480": ["Cada 8 horas", "Every 8 hours"],
		"minutes 60": ["Cada hora", "Every hour"],
		"minutes 90": ["Cada 1,5 horas", "Every 1.5 hours"],
		"minutes 45": ["Cada 45 minutos", "Every 45 minutes"]
	};
	const at = new Date(2027, 2, 5, 8).getTime();
	for (const [every, [es, en]] of Object.entries(cases)) {
		await setLocale("es");
		expect(everyText({ at, every })).toBe(es);
		await setLocale("en");
		expect(everyText({ at, every })).toBe(en);
	}
	await setLocale("es");
	const clock = (time: number) => `${new Date(time).getHours()} h`;
	expect(everyText({ at, every: "week 0123456 8:00,20:00" }, clock)).toBe(
		"Todos los días, 8 h, 20 h"
	);
	expect(everyText({ at, every: "minutes 480" }, clock)).toBe("Cada 8 horas, 8 h");
});

test("the day picked in the calendar completes the text", () => {
	const tuesday = startOfDay(new Date(2026, 11, 29));
	expect(read("dentista", tuesday)).toEqual(["Dentista", "2026-12-29 9:00"]);
	expect(read("dentista a las 6", tuesday)).toEqual(["Dentista", "2026-12-29 18:00"]);
	expect(read("dentista a las 7", tuesday)).toEqual(["Dentista", "2026-12-29 7:00"]);
	expect(read("vuelo a las 5 am", tuesday)).toEqual(["Vuelo", "2026-12-29 5:00"]);
	expect(read("dentista por la tarde", tuesday)).toEqual(["Dentista", "2026-12-29 15:00"]);
	expect(read("dentista mañana a las 6", tuesday)).toEqual(["Dentista", "2026-12-27 18:00"]);
	expect(read("dentista esta noche", tuesday)).toEqual(["Dentista", "2026-12-26 21:00"]);
	expect(read("dentista en 20 min", tuesday)).toEqual(["Dentista", "2026-12-26 11:55"]);
	expect(read("dentista a las 9 de la mañana", tuesday)).toEqual(["Dentista", "2026-12-29 9:00"]);
});

test("points at the words that say when", () => {
	const said = (text: string) =>
		readDraft(text, now).said.map(([from, to]) => text.slice(from, to));
	expect(said("llamar a Ana mañana a las 6")).toEqual(["mañana a las 6"]);
	expect(said("mañana llamar a Ana a las 6")).toEqual(["mañana", "a las 6"]);
	expect(said("a las 6 a comprar pan")).toEqual(["a las 6"]);
	expect(said("el 5 de enero, pagar la luz")).toEqual(["el 5 de enero"]);
	expect(said("pagar la luz 30/12 a las 10")).toEqual(["30/12 a las 10"]);
	expect(said("los lunes sacar la basura a las 8")).toEqual(["los lunes", "a las 8"]);
	expect(said("llamar a Ana")).toEqual([]);
});

test("offers times when the text says none", () => {
	const offer = (date: Date, picked: number | null = null) =>
		suggestTimes(date, picked).map(({ when, at }) => `${when} ${stamp(at)}`);
	expect(offer(now)).toEqual([
		"inAnHour 2026-12-26 12:35",
		"thisAfternoon 2026-12-26 15:00",
		"tomorrow 2026-12-27 9:00"
	]);
	expect(offer(new Date(2026, 11, 26, 16))[1]).toBe("tonight 2026-12-26 21:00");
	expect(offer(new Date(2026, 11, 26, 22))).toHaveLength(2);
	expect(offer(now, startOfDay(new Date(2026, 11, 29)))[0]).toBe("morning 2026-12-29 9:00");
});
