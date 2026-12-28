import { afterEach, expect, test } from "bun:test";
import { findLyrics, lyricIndex, LyricsBusy, parseLrc, songQuery } from "../src/lyrics";

// Invented words: no real song is quoted here.
const LRC = `[ar:Banda Inventada]
[offset:+500]
[00:10.50]primera línea de prueba
[00:12]<00:12.10>segunda <00:12.40>línea
[00:20.00][00:30.25]estribillo inventado
[00:25.00]
línea sin tiempo`;

test("parses times, repeated lines, offset and word marks", () => {
	expect(parseLrc(LRC)).toEqual([
		{ at: 10000, text: "primera línea de prueba" },
		{ at: 11500, text: "segunda línea" },
		{ at: 19500, text: "estribillo inventado" },
		{ at: 24500, text: "" },
		{ at: 29750, text: "estribillo inventado" }
	]);
	expect(parseLrc("sin marcas")).toEqual([]);
});

test("finds the line being sung", () => {
	const lines = parseLrc(LRC);
	expect(lyricIndex(lines, 0)).toBe(-1);
	expect(lyricIndex(lines, 10000)).toBe(0);
	expect(lyricIndex(lines, 19499)).toBe(1);
	expect(lyricIndex(lines, 999999)).toBe(4);
	expect(lyricIndex([], 5)).toBe(-1);
});

test("cleans up titles from browsers and players", () => {
	expect(songQuery("Tema Inventado (Official Video)", "Banda Inventada")).toEqual({
		title: "Tema Inventado",
		artist: "Banda Inventada"
	});
	expect(
		songQuery("Banda Inventada - Tema Inventado [Letra] ft. Otra Voz", "BandaInventadaVEVO")
	).toEqual({
		title: "Tema Inventado",
		artist: "Banda Inventada"
	});
	expect(songQuery("Tema Inventado", "Banda Inventada - Topic")).toEqual({
		title: "Tema Inventado",
		artist: "Banda Inventada"
	});
	expect(songQuery("Tema - Parte Dos", "Banda Inventada")).toEqual({
		title: "Tema - Parte Dos",
		artist: "Banda Inventada"
	});
});

test("finds the song behind what browsers and players add", () => {
	const song = { title: "Tema Inventado", artist: "Banda Inventada" };
	for (const [title, artist] of [
		["Tema Inventado - Remastered 2011", "Banda Inventada"],
		["Tema Inventado - 2011 Remaster", "Banda Inventada"],
		["Tema Inventado - En Vivo", "Banda Inventada"],
		["Tema Inventado (feat. Otra Voz)", "Banda Inventada"],
		["Tema Inventado featuring Otra Voz", "Banda Inventada"],
		["Tema Inventado (con Otra Voz)", "Banda Inventada feat. Otra Voz"],
		["Banda Inventada - Tema Inventado (Video Oficial)", "Un Canal Cualquiera"],
		["Banda Inventada – Tema Inventado Official Music Video", "Un Canal Cualquiera"],
		["Banda Inventada - Tema Inventado | Letra", "Un Canal Cualquiera"],
		["Banda Inventada - Tema Inventado", ""]
	]) {
		expect(songQuery(title, artist)).toEqual(song);
	}
	// Words that belong to the name stay.
	expect(songQuery("La Letra", "Banda Inventada").title).toBe("La Letra");
	expect(songQuery("Video", "Banda Inventada").title).toBe("Video");
	expect(songQuery("Con Calma", "Banda Inventada").title).toBe("Con Calma");
});

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
/** Answers each request with the next response and notes what was asked. */
function answer(...responses: Response[]) {
	const asked: string[] = [];
	globalThis.fetch = (async (url: string) => {
		asked.push(url.replace("https://lrclib.net/api/", ""));
		return responses.shift()!;
	}) as unknown as typeof fetch;
	return asked;
}
const record = (duration: number, words: string | null, instrumental = false) => ({
	duration,
	instrumental,
	syncedLyrics: words && `[00:01.00]${words}`
});
const find = () =>
	findLyrics(
		"Tema Inventado (Video Oficial)",
		"Banda Inventada",
		200,
		new AbortController().signal
	);

test("asks once when the recording is known", async () => {
	const asked = answer(Response.json(record(200, "palabras de prueba")));
	expect(await find()).toEqual([{ at: 1000, text: "palabras de prueba" }]);
	expect(asked).toEqual(["get?track_name=Tema+Inventado&artist_name=Banda+Inventada&duration=200"]);
});

test("searches when it is not, and takes the recording of the same length", async () => {
	const none = new Response("{}", { status: 404 });
	const asked = answer(
		none,
		Response.json([
			record(260, "otra versión"),
			record(202, "casi"),
			record(201, null),
			record(199, "esta")
		])
	);
	expect((await find())[0].text).toBe("esta");
	expect(asked[1]).toBe("search?track_name=Tema+Inventado&artist_name=Banda+Inventada");
	answer(new Response("{}", { status: 404 }), Response.json([record(260, "otra versión")]));
	expect(await find()).toEqual([]);
});

test("does not look further for an instrumental, and waits when told to", async () => {
	expect(answer(Response.json(record(200, null, true)))).toHaveLength(0);
	expect(await find()).toEqual([]);
	answer(new Response("", { status: 429, headers: { "Retry-After": "12" } }));
	const busy = await find().catch((error) => error);
	expect(busy).toBeInstanceOf(LyricsBusy);
	expect(busy.retryMs).toBe(12000);
});
