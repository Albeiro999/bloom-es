import { t, LOCALES } from "../i18n";
import coverage from "../i18n/coverage.json";

/** How much of a language is translated, from 0 to 100. */
export const translated = (code: string) => (coverage as Record<string, number>)[code] ?? 0;

/** The languages for a `<select>`: the whole ones, and below the ones on their way. */
export function LanguageOptions() {
	const partial = LOCALES.filter(({ code }) => translated(code) < 100).sort(
		(a, b) => translated(b.code) - translated(a.code)
	);
	return (
		<>
			{LOCALES.filter(({ code }) => translated(code) === 100).map(({ code, nativeName }) => (
				<option key={code} value={code}>
					{nativeName}
				</option>
			))}
			{partial.length > 0 && (
				<optgroup label={t("settings.general.languagePartial")}>
					{partial.map(({ code, nativeName }) => (
						<option key={code} value={code}>
							{`${nativeName} · ${translated(code)} %`}
						</option>
					))}
				</optgroup>
			)}
		</>
	);
}
