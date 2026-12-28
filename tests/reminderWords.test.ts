import { afterAll, describe, expect, test } from "bun:test";
import { setLocale } from "../src/i18n";
import { readDraft } from "../src/reminders";

// Monday, December 28, 2026, 10:00.
const now = new Date(2026, 11, 28, 10);
const at = (day: number, hour: number, minute = 0) =>
	new Date(2026, 11, day, hour, minute).getTime();
const read = (text: string) => {
	const { text: name, at, every } = readDraft(text, now);
	return [name, at, ...(every ? [every] : [])];
};

afterAll(() => setLocale("en"));

const CASES: Record<string, [string, string, number, string?][]> = {
	"pt-BR": [
		["amanhã às 18:00 ligar para Ana", "Ligar para Ana", at(29, 18)],
		["ligar para Ana amanhã às 18h30", "Ligar para Ana", at(29, 18, 30)],
		["reunião na quarta-feira às 8 e meia da manhã", "Reunião", at(30, 8, 30)],
		["pagar a luz hoje à noite", "Pagar a luz", at(28, 21)],
		["tirar o bolo em 2 horas", "Tirar o bolo", at(28, 12)],
		["remédio todos os dias às 8h", "Remédio", at(29, 8), "week 0123456 8:00"],
		["academia toda segunda às 19h", "Academia", at(28, 19), "week 1 19:00"],
		["pagar a segunda parcela amanhã", "Pagar a segunda parcela", at(29, 9)],
		["ano novo 31 de dezembro à meia-noite", "Ano novo", at(32, 0)]
	],
	fr: [
		["appeler Ana demain à 18h", "Appeler Ana", at(29, 18)],
		["appeler Ana après-demain à 8h30", "Appeler Ana", at(30, 8, 30)],
		["dentiste jeudi à 9h", "Dentiste", at(31, 9)],
		["dîner ce soir", "Dîner", at(28, 21)],
		["sortir le gâteau dans 20 minutes", "Sortir le gâteau", at(28, 10, 20)],
		["médicament tous les jours à 8h", "Médicament", at(29, 8), "week 0123456 8:00"],
		["fête le 31 décembre à midi", "Fête", at(31, 12)]
	],
	it: [
		["chiamare Ana domani alle 18", "Chiamare Ana", at(29, 18)],
		["chiamare Ana dopodomani alle 8 e mezza di mattina", "Chiamare Ana", at(30, 8, 30)],
		["dentista giovedì alle 9:15", "Dentista", at(31, 9, 15)],
		["cena stasera", "Cena", at(28, 21)],
		["togliere la torta tra un'ora", "Togliere la torta", at(28, 11)],
		["palestra ogni lunedì alle 19", "Palestra", at(28, 19), "week 1 19:00"]
	],
	ru: [
		["завтра в 18:00 позвонить Анне", "Позвонить Анне", at(29, 18)],
		["врач в среду в 9 утра", "Врач", at(30, 9)],
		["ужин сегодня вечером", "Ужин", at(28, 21)],
		["торт через 20 минут", "Торт", at(28, 10, 20)],
		["праздник 31 декабря в 20:00", "Праздник", at(31, 20)]
	]
};

for (const [locale, cases] of Object.entries(CASES))
	describe(locale, () => {
		for (const [text, name, when, every] of cases)
			test(text, async () => {
				await setLocale(locale as Parameters<typeof setLocale>[0]);
				expect(read(text)).toEqual([name, when, ...(every ? [every] : [])]);
			});
	});

test("un día en un idioma que no lee: pregunta, no lo pone hoy", async () => {
	await setLocale("en");
	for (const text of [
		"Morgen um 18:00 Ana anrufen",
		"明日 18:00 電話",
		"내일 18:00 전화",
		"कल 18:00 फोन"
	])
		expect(readDraft(text, now).at).toBeNull();
	await setLocale("es");
	expect(readDraft("cenar con Martina hoy a las 20:00", now).at).toBe(at(28, 20));
});
