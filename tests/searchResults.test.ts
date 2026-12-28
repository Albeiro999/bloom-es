import { beforeAll, describe, expect, test } from "bun:test";
import type { AppInfo } from "../src/dockApps";
import { setLocale, t } from "../src/i18n";
import {
	buildRows,
	fileFits,
	folderText,
	recentPrograms,
	suggestions,
	type FileHit,
	type Row,
	type SearchData
} from "../src/search/results";
import { ACTION_IDS, ACTION_WORDS, SETTINGS_PAGES } from "../src/search/sources";

beforeAll(() => setLocale("es"));

// A Friday, 10:00 local time.
const NOW = new Date(2026, 11, 25, 10, 0).getTime();
const DAY = 86_400_000;

const app = (name: string, extra: Partial<AppInfo> = {}): AppInfo => ({
	name,
	path: `C:\\${name}.exe`,
	icon: null,
	is_running: false,
	...extra
});
const open = (name: string, ...titles: string[]) =>
	app(name, { is_running: true, hwnd: 1, all_hwnds: titles.map((title, i) => [i + 1, title]) });

const [code, brave, discord, steam] = [
	app("Visual Studio Code"),
	open("Brave", "GitHub - Brave", "Clima - Brave"),
	app("Discord", { is_background: true, is_running: true }),
	app("Steam")
];
const file = (name: string, folder: string, days = 0, is_dir = false): FileHit => ({
	path: `${folder}\\${name}`,
	name,
	folder,
	is_dir,
	modified: NOW - days * DAY
});

function data(query: string, extra: Partial<SearchData> = {}): SearchData {
	return {
		query,
		now: NOW,
		locale: "es-BO",
		hour12: false,
		history: {},
		programs: [code, brave, discord, steam],
		pinned: [],
		actions: ACTION_IDS.map((id) => ({
			id,
			label: t(`notch.search.actions.${id}.label`),
			detail: t(`notch.search.actions.${id}.detail`),
			words: ACTION_WORDS[id]
		})),
		pages: SETTINGS_PAGES.map(({ id, page, words }) => ({
			id,
			uri: `ms-settings:${page}`,
			label: t(`notch.search.pages.${id}`),
			detail: "Configuración de Windows",
			words
		})),
		files: [],
		engine: "google",
		...extra
	};
}
const rows = (query: string, extra?: Partial<SearchData>) => buildRows(data(query, extra));
const titles = (list: Row[]) => list.map((row) => row.title);

describe("the direct answer", () => {
	test("a sum shows and copies its result, as it is written in the country", () => {
		expect(rows("15% de 200")[0]).toMatchObject({
			verb: "Copiar",
			title: "30",
			subtitle: "15% de 200 =",
			action: { kind: "copy", text: "30" }
		});
		expect(rows("10000*1,5=")[0]).toMatchObject({ title: "15.000", action: { text: "15000" } });
		expect(rows("1/8", { locale: "es-MX" })[0].title).toBe("0.125");
	});
	test("a conversion", () => {
		const [first] = rows("10 km a millas");
		expect(first).toMatchObject({ title: "6,2137 mi", subtitle: "10 km =" });
		expect(first.action).toEqual({ kind: "copy", text: "6,2137" });
	});
	test("a timer says when it ends", () => {
		expect(rows("temporizador 1 h 30")[0]).toMatchObject({
			verb: "Iniciar",
			title: "1 h 30 min",
			subtitle: "Temporizador · termina a las 11:30",
			action: { kind: "timer", seconds: 5400 }
		});
	});
	test("a reminder says the day and the time", () => {
		const [first] = rows("recuérdame llamar a Ana mañana a las 6");
		expect(first).toMatchObject({
			verb: "Guardar",
			title: "Llamar a Ana",
			subtitle: "Mañana, 18:00"
		});
		expect(first.action).toEqual({
			kind: "reminder",
			text: "Llamar a Ana",
			at: new Date(2026, 11, 26, 18, 0).getTime()
		});
		expect(rows("recuérdame pagar la luz el lunes a las 10:30")[0].subtitle).toBe(
			"Lunes, 28 de diciembre, 10:30"
		);
	});
	test("one that repeats says how", () => {
		const [first] = rows("recuérdame todos los días a las 8 tomar la pastilla");
		expect(first).toMatchObject({
			title: "Tomar la pastilla",
			subtitle: "Todos los días, 08:00"
		});
		expect(first.action).toEqual({
			kind: "reminder",
			text: "Tomar la pastilla",
			at: new Date(2026, 11, 26, 8, 0).getTime(),
			every: "week 0123456 8:00"
		});
		expect(rows("los lunes y jueves a las 7 inglés")[0].subtitle).toBe("Lun, jue, 07:00");
	});
	test("an hour is enough to offer a reminder, a number or a date is not", () => {
		for (const [query, title, subtitle] of [
			["mañana a las 6 llamar a Ana", "Llamar a Ana", "Mañana, 18:00"],
			["dentista el 5 de enero a las 10", "Dentista", "Martes, 5 de enero de 2027, 10:00"],
			["mañana 16:30 partido", "Partido", "Mañana, 16:30"],
			["lunch at 1pm", "Lunch", "Hoy, 13:00"],
			["en 3 días pagar la luz", "Pagar la luz", "Lunes, 28 de diciembre, 09:00"],
			["pagar la luz 30/12 a las 10", "Pagar la luz", "Miércoles, 30 de diciembre, 10:00"]
		])
			expect(rows(query)[0]).toMatchObject({ title, subtitle, action: { kind: "reminder" } });
		for (const query of [
			"escala 1:50",
			"foto 5 mayo",
			"clima mañana",
			"a las 6",
			"ir a la playa",
			"los lunes al sol"
		])
			expect(rows(query).some((row) => row.action.kind === "reminder")).toBe(false);
	});
	test("a wait asks for a reminder when the text starts with it", () => {
		for (const query of [
			"en 10 minutos sacar la pizza",
			"dentro de una hora sacar la pizza",
			"cada 8 horas sacar la pizza"
		])
			expect(rows(query)[0]).toMatchObject({
				title: "Sacar la pizza",
				action: { kind: "reminder" }
			});
		for (const query of [
			"recetas en 10 minutos",
			"en la noche estrellada",
			"en 10 minutos",
			"ibuprofeno cada 8 horas"
		])
			expect(rows(query).some((row) => row.action.kind === "reminder")).toBe(false);
	});
	test("without a time it shows how to go on, and Enter writes it", () => {
		const [first] = rows("recuérdame pagar la luz");
		expect(first).toMatchObject({ title: "Pagar la luz", verb: "Mañana a las 9" });
		expect(first.action).toEqual({ kind: "fill", text: "recuérdame pagar la luz mañana a las 9" });
		for (const query of ["temporizador", "recuérdame"]) {
			const { action } = rows(query)[0];
			expect(action.kind).toBe("fill");
			if (action.kind === "fill") expect(rows(action.text)[0].verb).toMatch(/Iniciar|Guardar/);
		}
	});
	test("an hour of today already gone makes room for another", () => {
		const [first] = rows("recuérdame hoy a las 9 am llamar a Ana");
		expect(first).toMatchObject({ title: "Llamar a Ana", verb: "Mañana a las 9" });
		expect(first.action.kind).toBe("fill");
		if (first.action.kind === "fill")
			expect(rows(first.action.text)[0]).toMatchObject({
				title: "Llamar a Ana",
				subtitle: "Mañana, 09:00"
			});
		expect(rows("recuérdame hoy a las 9 am")[0].title).toBe("Recordatorio");
	});
	test("none for plain words, and an address opens", () => {
		expect(rows("brave").some((row) => row.verb)).toBe(false);
		expect(rows("youtube.com")[0]).toMatchObject({
			title: "Ir a youtube.com",
			action: { kind: "web", url: "https://youtube.com" }
		});
	});
});

describe("order", () => {
	const informe = file("Informe.pdf", "C:\\Users\\ana\\Documents");

	test("programs, then the web, always last", () => {
		expect(titles(rows("ste"))).toEqual(["Steam", "Buscar «ste» en la web"]);
	});
	test("windows by their title, unless it is the program's own", () => {
		const [first, second] = rows("git");
		expect(first).toMatchObject({
			id: "win:1",
			title: "GitHub",
			subtitle: "Ventana de Brave",
			action: { kind: "window", hwnd: 1 }
		});
		expect(second.id).toBe("web");
		const alone = rows("brave", { programs: [open("Brave", "Brave")] });
		expect(alone.map((row) => row.id)).toEqual(["app:C:\\Brave.exe", "web"]);
	});
	test("actions and pages of Windows by the words people use", () => {
		const expected = {
			wifi: "page:wifi",
			"modo oscuro": "action:darkMode",
			basura: "action:emptyBin",
			captura: "action:screenshot",
			bloquear: "action:lock",
			silenciar: "action:microphone",
			ajustes: "action:bloomSettings",
			brillo: "page:display",
			suspender: "action:sleep",
			apagar: "action:shutDown",
			reiniciar: "action:restart",
			"cerrar sesión": "action:signOut",
			actualizar: "page:update",
			impresora: "page:printers",
			desinstalar: "page:apps",
			contraseña: "page:signIn",
			audífonos: "page:sound",
			"acerca de": "page:about"
		};
		const first = Object.keys(expected).map((query) => [query, rows(query)[0].id]);
		expect(Object.fromEntries(first)).toEqual(expected);
	});
	test("and by whole questions", () => {
		expect(rows("configuración de sonido")[0]).toMatchObject({
			id: "page:sound",
			action: { uri: "ms-settings:sound" }
		});
		expect(rows("ajustes de la pantalla")[0].id).toBe("page:display");
	});
	test("a file never goes above a good match, and goes above a loose one", () => {
		const files = [file("Steam notas.txt", "C:\\x"), informe];
		expect(titles(rows("steam", { files })).slice(0, 2)).toEqual(["Steam", "Steam notas.txt"]);
		// "dsc" are only loose letters of Discord.
		expect(rows("dsc")[0].title).toBe("Discord");
		expect(rows("dsc", { files: [file("dsc.jpg", "C:\\x")] })[0].title).toBe("dsc.jpg");
	});
	test("files of the previous text stay only while they fit", () => {
		expect(rows("inf", { files: [informe] })[0].title).toBe("Informe.pdf");
		expect(titles(rows("infx", { files: [informe] }))).toEqual(["Buscar «infx» en la web"]);
		expect(fileFits("INFORME pdf", informe)).toBe(true);
	});
	test("what is opened often goes first", () => {
		const two = { programs: [app("Steam"), app("Studio")] };
		expect(rows("st", two)[0].title).toBe("Steam");
		const history: SearchData["history"] = { "app:C:\\Studio.exe": [6, NOW] };
		expect(rows("st", { ...two, history })[0].title).toBe("Studio");
	});
	test("every row has its own id", () => {
		const ids = rows("a", { files: [informe] }).map((row) => row.id);
		expect(new Set(ids).size).toBe(ids.length);
	});
	test("only the web when nothing fits, with any character", () => {
		expect(rows("<b>&zz")).toEqual([
			{
				id: "web",
				title: "Buscar «<b>&zz» en la web",
				ranges: [[8, 14]],
				subtitle: "Google",
				action: { kind: "web", url: "https://www.google.com/search?q=%3Cb%3E%26zz" },
				strong: false
			}
		]);
	});
});

describe("what a row says", () => {
	test("whether a program is open, and Ctrl+Enter only then", () => {
		expect(rows("steam")[0]).toMatchObject({ subtitle: "Programa", secondary: undefined });
		expect(rows("brave")[0]).toMatchObject({
			subtitle: "Abierto · 2 ventanas",
			secondary: { kind: "newWindow" }
		});
		expect(rows("discord")[0]).toMatchObject({
			subtitle: t("ui.dock.runningInBackground"),
			secondary: undefined
		});
	});
	test("where a file is, and when it changed", () => {
		const files = [
			file("Informe 1.pdf", "C:\\Users\\ana\\Documents"),
			file("Informe 2.pdf", "C:\\Users\\ana\\Downloads\\2026", 1),
			file("Informe 3", "D:\\Trabajo", 30, true),
			file("Informe 4.pdf", "D:\\", 400)
		];
		expect(rows("informe", { files }).map((row) => row.subtitle)).toEqual([
			"Documentos · hoy",
			"Descargas › 2026 · ayer",
			"D: › Trabajo · 25 nov",
			"D: · 20 nov 2025",
			"Google"
		]);
	});
	test("a long folder keeps its ends", () => {
		expect(folderText("C:\\Users\\ana\\Documents\\U\\2026\\Tesis")).toBe("Documentos › … › Tesis");
		expect(folderText("C:\\Users\\ana")).toBe("C: › Users › ana");
	});
	test("which letters match", () => {
		expect(rows("code")[0].ranges).toEqual([[14, 18]]);
		expect(rows("vsc")[0].ranges).toEqual([
			[0, 1],
			[7, 8],
			[14, 15]
		]);
		// Found by another word: nothing to light up.
		expect(rows("basura")[0].ranges).toEqual([]);
	});
});

test("a pinned program is found even if it is not in the Start menu", () => {
	const portable = app("Mi juego", { path: "D:\\Juegos\\MiJuego\\juego.exe" });
	const pinned = [brave, portable];
	const programs = (query: string) =>
		titles(rows(query, { pinned }).filter((row) => row.action.kind === "program"));
	expect(programs("mi juego")).toEqual(["Mi juego"]);
	expect(programs("brave")).toEqual(["Brave"]);
	const history = { [`app:${portable.path}`]: [3, NOW] } as SearchData["history"];
	expect(titles(recentPrograms(data("", { history, pinned })))).toEqual(["Mi juego", "Brave"]);
});

describe("before typing", () => {
	test("the programs opened most, filled up with the Dock's", () => {
		const history: SearchData["history"] = {
			"app:C:\\Discord.exe": [1, NOW],
			"app:C:\\Steam.exe": [5, NOW],
			"app:C:\\Desinstalado.exe": [9, NOW]
		};
		const pinned = [code, steam];
		expect(titles(recentPrograms(data("", { history, pinned })))).toEqual([
			"Steam",
			"Discord",
			"Visual Studio Code"
		]);
		expect(titles(recentPrograms(data("", { pinned })))).toEqual(["Visual Studio Code", "Steam"]);
	});
	test("things to try that work", () => {
		const list = suggestions();
		expect(list).toHaveLength(3);
		for (const { action } of list) {
			expect(action.kind).toBe("fill");
			if (action.kind === "fill") expect(rows(action.text)[0].verb).toBeTruthy();
		}
	});
});
