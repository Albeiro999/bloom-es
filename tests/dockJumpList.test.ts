import { expect, test } from "bun:test";
import { jumpRows, type JumpListItem } from "../src/dockJumpList";

const item = (title: string, path = title): JumpListItem => ({
	title,
	path,
	args: "",
	working_dir: "",
	category: ""
});

test("recent and then frequent, without repeats and capped", () => {
	const rows = jumpRows({
		recent: [item("a"), item("b")],
		frequent: [item("A", "A"), item("c"), item("d"), item("e"), item("f")],
		tasks: [item("1"), item("2"), item("3"), item("4"), item("5")]
	});
	expect(rows.recent.map((r) => r.title)).toEqual(["a", "b", "c", "d", "e"]);
	expect(rows.tasks).toHaveLength(4);
	expect(jumpRows(null)).toEqual({ recent: [], tasks: [] });
});
