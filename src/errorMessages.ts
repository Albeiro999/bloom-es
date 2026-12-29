import { t } from "./i18n";

const KEYS = {
	ERR_IN_USE: "errors.inUse",
	ERR_NOT_FOUND: "errors.notFound",
	ERR_ACCESS_DENIED: "errors.accessDenied",
	ERR_BUSY: "errors.busy",
	ERR_CALENDAR_URL: "errors.calendarUrl",
	ERR_CALENDAR_LIMIT: "errors.calendarLimit",
	ERR_CALENDAR_FORMAT: "errors.calendarFormat",
	ERR_UIPI_ELEVATED: "errors.uipiElevated",
	ERR_EXISTS: "errors.exists"
} as const;

export type ErrorCode = keyof typeof KEYS;

const textOf = (error: unknown) => (error instanceof Error ? error.message : String(error ?? ""));

/** The code the backend put before the detail ("ERR_IN_USE:E:\\"), if it is one of the known ones. */
export function errorCode(error: unknown): ErrorCode | null {
	const code = /^(ERR_[A-Z_]+)(?::|$)/.exec(textOf(error).trim())?.[1];
	return code && code in KEYS ? (code as ErrorCode) : null;
}

/** What to tell the user: what happened and what to do, never the backend's own English. */
export function errorMessage(error: unknown, fallback = t("dock.actionFailed")): string {
	const code = errorCode(error);
	return code ? t(KEYS[code]) : fallback;
}
