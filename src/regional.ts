// How the PC writes things (clock, week, degrees, wind), asked of Windows once per window.
import { invoke } from "@tauri-apps/api/core";

export type WindUnit = "kmh" | "mph" | "ms";

export interface SystemLocaleDefaults {
	locale_tag: string;
	use_24h: boolean;
	/** 0 Sunday, 1 Monday, 6 Saturday. */
	first_day_of_week: number;
	temp_unit: "c" | "f";
	wind_unit: WindUnit;
}

export const WIND_LABELS: Record<WindUnit, string> = { kmh: "km/h", mph: "mph", ms: "m/s" };

const isWindUnit = (value: unknown): value is WindUnit =>
	value === "kmh" || value === "mph" || value === "ms";

/** For a fresh install: what to save for the keys that have no value in `saved`. */
export function freshDefaults(
	d: SystemLocaleDefaults,
	saved: Record<string, unknown>
): Record<string, string> {
	const values = {
		"bloom-time-format-24h": String(d.use_24h),
		// The calendar starts on Sunday or Monday: a Saturday week shows as Sunday.
		"bloom-calendar-monday-first": String(d.first_day_of_week === 1),
		"bloom-temp-unit": d.temp_unit === "f" ? "fahrenheit" : "celsius"
	};
	return Object.fromEntries(Object.entries(values).filter(([key]) => !(key in saved)));
}

export function windUnit(setting: string | null, system: WindUnit | null): WindUnit {
	return isWindUnit(setting) ? setting : (system ?? "kmh");
}

export function windSpeed(kmh: number, unit: WindUnit): number {
	return Math.round(unit === "mph" ? kmh / 1.609344 : unit === "ms" ? kmh / 3.6 : kmh);
}

let region: SystemLocaleDefaults | null = null;
let loading: Promise<SystemLocaleDefaults | null> | undefined;

export function loadRegion(): Promise<SystemLocaleDefaults | null> {
	loading ??= (async () => {
		try {
			const d = await invoke<SystemLocaleDefaults>("get_system_locale_defaults");
			if (
				typeof d?.locale_tag === "string" &&
				typeof d.use_24h === "boolean" &&
				typeof d.first_day_of_week === "number" &&
				(d.temp_unit === "c" || d.temp_unit === "f") &&
				isWindUnit(d.wind_unit)
			)
				region = d;
		} catch {
			/* Outside Tauri, or a backend without the command. */
		}
		return region;
	})();
	return loading;
}

/** What `loadRegion` found, once it has. */
export const systemRegion = () => region;
