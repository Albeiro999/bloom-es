import { describe, expect, test } from "bun:test";
import { supportReport } from "../src/settings/supportReport";

const facts = {
	version: "4.0.0",
	windows: "Windows 11 (19.0.0)",
	webview: "159.0.4402.78",
	screens: [
		{ width: 1920, height: 1080, scale: 1 },
		{ width: 2560, height: 1440, scale: 1.5 }
	]
};

describe("supportReport", () => {
	test("says what the PC is and what is on", () => {
		const report = supportReport({
			...facts,
			settings: {
				"bloom-dock-lens": "true",
				"bloom-search-hotkey": "alt+space",
				"bloom-control-buttons": "focus,battery,mic",
				"bloom-theme-color": "#38A3DE",
				"bloom-theme-opacity": "0.8"
			}
		});
		expect(report).toBe(
			[
				"Bloom Plus 4.0.0",
				"Windows 11 (19.0.0), WebView2 159.0.4402.78",
				"1920×1080 @ 100%, 2560×1440 @ 150%",
				"",
				"dock-lens: true",
				"search-hotkey: alt+space",
				"control-buttons: focus,battery,mic",
				"theme-color: #38A3DE",
				"theme-opacity: 0.8"
			].join("\n")
		);
	});
	test("carries nothing of the user, however it is written", () => {
		const settings = {
			"bloom-notes-text": "clave",
			"bloom-reminders": '[{"text":"dentista"}]',
			"bloom-weather-city": "Oruro",
			"bloom-weather-lat": "-17.96",
			"bloom-weather-lon": "-67.11",
			"bloom-weather-cached-condition": "rain",
			"bloom-dock-flowers": '{"banco":{"color":"red"}}',
			"bloom-dock-groups": '[{"name":"Trabajo"}]',
			"bloom-dock-extras-custom-folders": '["C:/Users/ana/Fotos"]',
			"bloom-dock-hidden-background-paths": '["c:/juegos/x.exe"]',
			"bloom-profiles": '[{"name":"Casa"}]',
			"bloom-profile-active": "casa",
			"bloom-device-looks": '{"Audífonos de Ana":"buds"}',
			"bloom-search-history": '{"banco":3}',
			"bloom-start-icon": "custom:C:\\Users\\ana\\yo.png",
			// A path where a choice should be, written by hand in the file.
			"bloom-search-engine": "C:\\Users\\ana",
			"bloom-notch-default-panel": "a name of someone"
		};
		expect(supportReport({ ...facts, settings }).split("\n")).toHaveLength(4);
	});
	test("appends recent diagnostic events when present", () => {
		const report = supportReport({
			...facts,
			settings: {},
			events: ["1700000000 startup version=4.0.0", "1700000005 settings save failed"]
		});
		expect(report).toContain("\n\nRecent events:\n1700000000 startup version=4.0.0");
	});
});
