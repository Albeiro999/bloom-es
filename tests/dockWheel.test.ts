import { expect, test } from "bun:test";
import { sessionsOf } from "../src/dockWheel";

const s = (process_path: string | null) => ({ process_path });
const sessions = [
	s("C:\\Apps\\Spotify.exe"),
	s("C:\\Edge\\msedge.exe"),
	s("D:\\Other\\player.exe"),
	s(null)
];

test("a program's sessions are found by path, whatever the case", () => {
	expect(sessionsOf({ path: "c:/apps/spotify.exe" }, sessions)).toEqual([sessions[0]]);
});

test("only browsers and packaged apps fall back to the executable's name", () => {
	expect(sessionsOf({ path: "C:\\x\\player.exe" }, sessions)).toEqual([]);
	expect(sessionsOf({ path: "Vendor.App", executable: "player.exe" }, sessions)).toEqual([
		sessions[2]
	]);
	expect(sessionsOf({ path: "C:\\y\\msedge.exe" }, sessions)).toEqual([sessions[1]]);
});
