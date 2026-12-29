// How the PC writes things (clock, week, degrees, wind), asked of Windows once per window.
import { invoke } from "@tauri-apps/api/core";
import { getFormatLocale } from "./i18n";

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

/** 0.85 → "85%" or "85 %", as the language writes it. */
export function formatPercent(share: number): string {
	return new Intl.NumberFormat(getFormatLocale(), {
		style: "percent",
		maximumFractionDigits: 0
	}).format(share);
}

const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"];

/** "1.5 GB", "1,5 Go". With `rate`, per second. */
export function formatBytes(bytes: number, rate = false): string {
	let value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
	let step = 0;
	while (value >= 1024 && step < BYTE_UNITS.length - 1) {
		value /= 1024;
		step += 1;
	}
	return new Intl.NumberFormat(getFormatLocale(), {
		style: "unit",
		unit: BYTE_UNITS[step] + (rate ? "-per-second" : ""),
		// "0B", not "0 byte".
		unitDisplay: step === 0 ? "narrow" : "short",
		maximumFractionDigits: step === 0 || value >= 100 ? 0 : 1
	}).format(value);
}

/** An hour of the day for a narrow column: "3" and "pm", "15" and "h" (or "Uhr"). */
export function formatHourLabel(hour: number, clock24h: boolean): { hour: string; unit: string } {
	const parts = new Intl.DateTimeFormat(getFormatLocale(), {
		hour: "numeric",
		hourCycle: clock24h ? "h23" : "h12",
		timeZone: "UTC"
	}).formatToParts(Date.UTC(2024, 0, 1, hour));
	const number = parts.find(({ type }) => type === "hour")?.value ?? String(hour);
	const around = parts
		.filter(({ type }) => type === (clock24h ? "literal" : "dayPeriod"))
		.map(({ value }) => value)
		.join("");
	return {
		hour: String(Number(number)),
		// "a. m." → "am".
		unit: around.replace(/[\s.]/g, "").toLowerCase() || (clock24h ? "h" : "")
	};
}

const SOUTHERN_ZONES = new RegExp(
	"^(?:Australia|Antarctica|America/Argentina)/|" +
		"^America/(?:Araguaina|Asuncion|Bahia|Belem|Buenos_Aires|Campo_Grande|Catamarca|Cordoba|" +
		"Coyhaique|Cuiaba|Eirunepe|Fortaleza|Guayaquil|Jujuy|La_Paz|Lima|Maceio|Manaus|Mendoza|" +
		"Montevideo|Noronha|Porto_Velho|Punta_Arenas|Recife|Rio_Branco|Santarem|Santiago|Sao_Paulo)$|" +
		"^Africa/(?:Blantyre|Brazzaville|Bujumbura|Dar_es_Salaam|Gaborone|Harare|Johannesburg|Kigali|" +
		"Kinshasa|Luanda|Lubumbashi|Lusaka|Maputo|Maseru|Mbabane|Nairobi|Windhoek)$|" +
		"^Asia/(?:Dili|Jakarta|Jayapura|Makassar)$|^Atlantic/(?:South_Georgia|St_Helena|Stanley)$|" +
		"^Indian/(?:Antananarivo|Chagos|Christmas|Cocos|Comoro|Mahe|Mauritius|Mayotte|Reunion)$|" +
		"^Pacific/(?:Apia|Auckland|Chatham|Easter|Efate|Fakaofo|Fiji|Funafuti|Galapagos|Gambier|" +
		"Guadalcanal|Marquesas|Niue|Norfolk|Noumea|Pago_Pago|Pitcairn|Port_Moresby|Rarotonga|Tahiti|" +
		"Tongatapu|Wallis)$"
);

/** Which way the moon grows, until the coordinates of the city are known. */
export const isSouthernZone = (zone = Intl.DateTimeFormat().resolvedOptions().timeZone) =>
	SOUTHERN_ZONES.test(zone);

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
