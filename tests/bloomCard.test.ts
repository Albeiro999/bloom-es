import { describe, expect, test } from "bun:test";
import { CARD_LIMITS, readCards, validateCard, type CardNode } from "../src/bloomCardSchema";
import {
	readActivities,
	sortActivities,
	type LiveActivityItem
} from "../src/components/LiveActivityPill.data";
import {
	keepInside,
	PANEL_WIDGETS,
	parseWidgets,
	pinWidget,
	unpinWidget,
	WIDGET_SIZES,
	type DesktopWidgetPlacement
} from "../src/Widgets.layout";

const card = (body: unknown[], extra: object = {}) => ({ version: 1, title: "PC", body, ...extra });
const text = (value: string) => ({ type: "text", text: value });
const code = (value: unknown) => {
	const found = validateCard(value);
	return found.ok ? "ok" : found.error.code;
};
const where = (value: unknown) => {
	const found = validateCard(value);
	return !found.ok && "at" in found.error ? found.error.at : null;
};

const EVERY: CardNode[] = [
	{ type: "text", text: "Render 3 < 4 & listo: 50 %", size: "large", muted: true },
	{ type: "metric", label: "GPU", value: "61", unit: "°C", tone: "warn" },
	{ type: "bar", value: 0.4, label: "VRAM", tone: "good" },
	{ type: "sparkline", values: [1, 2.5, -3], label: "FPS" },
	{ type: "badge", text: "En vivo", tone: "bad" },
	{ type: "list", direction: "row", items: [{ type: "text", text: "Data: 5GB/s, curl (ok)" }] }
];

describe("a card", () => {
	test("every piece passes, as text and already read, and comes as a copy", () => {
		const own = card(EVERY, { accent: "#8A5CF6" });
		for (const value of [own, JSON.stringify(own)])
			expect(validateCard(value)).toEqual({ ok: true, card: own as never });
		const found = validateCard(own);
		expect(found.ok && found.card).not.toBe(own as never);
	});

	test("what is not a card", () => {
		for (const value of [null, undefined, 3, "", "hola", "[]", [], "{", () => 1])
			expect(code(value)).toBe("format");
		expect(code({ title: "x", body: [text("a")] })).toBe("version");
		expect(code({ ...card([text("a")]), version: 2 })).toBe("version");
	});

	test("nothing that the schema does not name", () => {
		expect(where(card([text("a")], { html: "a" }))).toBe("html");
		expect(where(card([{ ...text("a"), onClick: "a" }]))).toBe("body.0.onClick");
		expect(where(card([{ type: "image", src: "a" }]))).toBe("body.0.type");
		for (const type of ["toString", "__proto__", "constructor", ["text"], null])
			expect(where(card([{ type, text: "a" }]))).toBe("body.0.type");
		expect(
			code('{"version":1,"title":"a","body":[{"type":"text","text":"a"}],"__proto__":{"x":1}}')
		).toBe("value");
	});

	test("each field with its kind and its limits", () => {
		const wrong: unknown[] = [
			{ type: "text" },
			{ type: "text", text: "  " },
			{ type: "text", text: 3 },
			{ type: "text", text: "a", size: "huge" },
			{ type: "text", text: "a", size: undefined, muted: 1 },
			{ type: "text", text: "a".repeat(CARD_LIMITS.text + 1) },
			{ type: "metric", label: "a" },
			{ type: "bar", value: 1.1 },
			{ type: "bar", value: "0.5" },
			{ type: "bar", value: null },
			{ type: "sparkline", values: [1] },
			{ type: "sparkline", values: [1, "2"] },
			{ type: "sparkline", values: Array(CARD_LIMITS.points + 1).fill(1) },
			{ type: "badge", text: "a", tone: "red" },
			{ type: "list", items: [] },
			{ type: "list", items: "a" },
			null,
			[]
		];
		for (const node of wrong) expect([node, code(card([node]))]).toEqual([node, "value"]);
		for (const accent of ["red", "#fff", "#12345g", "var(--x)", "#123456;color:red"])
			expect(where(card([text("a")], { accent }))).toBe("accent");
		expect(where(card([]))).toBe("body");
		// NaN and Infinity are null once written down.
		expect(code(card([{ type: "bar", value: NaN }]))).toBe("value");
	});

	test("no HTML, no code and no addresses, however they are written", () => {
		for (const bad of [
			"<b>hola</b>",
			"<img src=x onerror=alert(1)>",
			"</p>",
			"<!-- a",
			"&lt;script&gt;",
			"&#60;",
			"javascript:alert(1)",
			"JaVaScRiPt :alert(1)",
			"java\u200bscript:alert(1)",
			"java\nscript:alert(1)",
			"vbscript:x",
			"data:text/html,x",
			"https://example.com/a.png",
			"mira ftp://a",
			"//example.com/a.png",
			"url(a.png)",
			"ｊavascript:alert(1)",
			"abc\u202egnp.exe"
		]) {
			expect([bad, code(card([text(bad)]))]).toEqual([bad, "unsafe"]);
			expect([bad, code(card([text("a")], { title: bad }))]).toEqual([bad, "unsafe"]);
		}
		expect(where(card([{ type: "list", items: [text("a"), text("<i>")] }]))).toBe(
			"body.0.items.1.text"
		);
	});

	test("the size, the depth and how many pieces", () => {
		const nest = (depth: number): unknown =>
			depth === 1 ? text("a") : { type: "list", items: [nest(depth - 1)] };
		expect(code(card([nest(CARD_LIMITS.depth)]))).toBe("ok");
		expect(code(card([nest(CARD_LIMITS.depth + 1)]))).toBe("depth");
		const many = (count: number) => card(Array(count).fill(text("a")));
		expect(code(many(CARD_LIMITS.nodes))).toBe("ok");
		expect(code(many(CARD_LIMITS.nodes + 1))).toBe("nodes");
		// The list and what is in it count together.
		const inside = { type: "list", items: Array(CARD_LIMITS.nodes).fill(text("a")) };
		expect(code(card([inside]))).toBe("nodes");
		expect(code(" ".repeat(CARD_LIMITS.bytes) + JSON.stringify(many(1)))).toBe("size");
		// Bytes, not letters.
		expect(code({ ...many(1), title: "ñ".repeat(CARD_LIMITS.bytes / 2) })).toBe("size");
	});

	test("one that never ends is refused, and does not hang", () => {
		const loop: Record<string, unknown> = card([text("a")]);
		loop.body = [loop];
		expect(code(loop)).toBe("format");
		expect(["format", "size"]).toContain(code("[".repeat(30_000)));
	});
});

test("of what the backend sends, only the cards that pass", () => {
	const good = card([text("a")]);
	expect(
		readCards([
			{ id: "pc", card: good },
			{ id: "../x", card: good },
			{ id: "bad", card: card([text("<b>")]) },
			{ id: 3, card: good },
			null
		]).map(({ id }) => id)
	).toEqual(["pc"]);
	expect(readCards({ pc: good })).toEqual([]);
});

describe("the widgets of the desktop", () => {
	const room = { width: 1920, height: 1040 };
	const place = { x: 10, y: 20 };

	test("what was kept by hand is read with care", () => {
		const read = parseWidgets(
			JSON.stringify([
				{ x: 10.4, y: 19.6, id: "zzz", kind: "weather", width: 9999, height: 1 },
				{ ...place, kind: "weather" },
				{ ...place, kind: "card", card_id: "build" },
				{ ...place, kind: "card", card_id: "../x" },
				{ ...place, kind: "browser" },
				{ kind: "notes", x: "1", y: 2 },
				null
			])
		);
		expect(read.map(({ id }) => id)).toEqual(["weather", "card:build"]);
		expect(read[0]).toMatchObject({ ...place, ...WIDGET_SIZES.weather });
		for (const wrong of [null, "", "{}", "[", "3"]) expect(parseWidgets(wrong)).toEqual([]);
	});

	test("each new one takes a free place, all of it in sight", () => {
		let widgets: DesktopWidgetPlacement[] = [];
		for (const kind of PANEL_WIDGETS) widgets = pinWidget(widgets, kind, room);
		widgets = pinWidget(widgets, "card", room, "build");
		expect(widgets).toHaveLength(PANEL_WIDGETS.length + 1);
		for (const [i, a] of widgets.entries()) {
			expect(keepInside(a, room)).toEqual({ x: a.x, y: a.y });
			for (const b of widgets.slice(i + 1)) {
				const apart =
					a.x + a.width <= b.x ||
					b.x + b.width <= a.x ||
					a.y + a.height <= b.y ||
					b.y + b.height <= a.y;
				expect(apart).toBe(true);
			}
		}
		// Twice the same one, or a card without a name, change nothing.
		expect(pinWidget(widgets, "notes", room)).toBe(widgets);
		expect(pinWidget(widgets, "card", room, "a b")).toBe(widgets);
		expect(parseWidgets(JSON.stringify(widgets))).toEqual(widgets);
		expect(unpinWidget(widgets, "card:build")).toHaveLength(PANEL_WIDGETS.length);
	});

	test("on a smaller display they come back in sight", () => {
		const box = { x: 3000, y: -50, width: 300, height: 200 };
		expect(keepInside(box, { width: 1280, height: 720 })).toEqual({ x: 980, y: 0 });
		expect(keepInside(box, { width: 100, height: 100 })).toEqual({ x: 0, y: 0 });
	});
});

describe("the live activities", () => {
	const item = { id: "a", source: "obs", title: "OBS", state: "live" };

	test("only what is understood is kept", () => {
		expect(readActivities([{ ...item, subtitle: null, progress: 7, accent: "red" }])).toEqual([
			{ ...item, progress: 1 } as LiveActivityItem
		]);
		expect(
			readActivities([
				item,
				item,
				{ ...item, id: "b", source: "x" },
				{ ...item, id: "c", state: "x" },
				{ ...item, id: "d", title: " " },
				7
			])
		).toHaveLength(1);
		expect(readActivities(null)).toEqual([]);
	});

	test("the one that waits for an answer goes first, and the finished ones last", () => {
		const states = ["done", "downloading", "waiting", "live", "recording"];
		const items = readActivities(states.map((state) => ({ ...item, id: state, state })));
		const actions = [{ id: "allow", label: "Allow" }];
		const asks = readActivities([{ ...item, id: "asks", state: "waiting", actions }]);
		expect(sortActivities([...items, ...asks]).map(({ id }) => id)).toEqual([
			"asks",
			"recording",
			"live",
			"downloading",
			"waiting",
			"done"
		]);
	});
});
