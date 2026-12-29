import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { flatten, isObject, validateCatalog, type Catalog } from "../src/i18n/catalog";
import { LOCALES } from "../src/i18n/runtime";
import { outdated, type Sources } from "./i18n-outdated";

const root = join(import.meta.dir, "..");
const directory = join(root, "src", "i18n", "locales");
const en = JSON.parse(readFileSync(join(directory, "en.json"), "utf8")) as Catalog;
const reference = flatten(en);
// Other names of each setting, for its search: a language may leave them out.
const wanted = new Map(
	[...reference].filter(
		([key]) =>
			!key.startsWith("settings.words.") &&
			!key.startsWith("settings5b.words.") &&
			!key.startsWith("platform6b.words.")
	)
);
const errors = validateCatalog(en, en, "en").map((issue) => `en: ${issue}`);
// Read by the language list of Bloom: how much of each language is translated.
const coverageFile = join(root, "src", "i18n", "coverage.json");
const coverage: Record<string, number> = {};
const sourcesFile = join(import.meta.dir, "i18n-sources.json");
const sources = JSON.parse(readFileSync(sourcesFile, "utf8")) as Record<string, Sources>;
// `--reviewed fr`: its translations are still right for the English of now.
const reviewedAt = process.argv.indexOf("--reviewed");
const reviewed = reviewedAt < 0 ? undefined : process.argv[reviewedAt + 1];
const registered = new Set(LOCALES.map((locale) => locale.code as string));

for (const name of readdirSync(directory)
	.filter((name) => name.endsWith(".json"))
	.sort()) {
	const locale = name.slice(0, -5);
	if (!registered.has(locale))
		errors.push(`${locale}: register this language in src/i18n/runtime.ts`);
	try {
		const catalog: unknown = JSON.parse(readFileSync(join(directory, name), "utf8"));
		errors.push(...validateCatalog(en, catalog, locale).map((issue) => `${locale}: ${issue}`));
		const translated = flatten(catalog);
		const missing = [...wanted.keys()].filter((key) => !translated.has(key));
		console.log(
			`${locale}: ${wanted.size - missing.length}/${wanted.size} English messages covered; ${missing.length} use English fallback`
		);
		// Down, so that only a whole language says 100.
		coverage[locale] = Math.floor((100 * (wanted.size - missing.length)) / wanted.size);
		if (locale !== "en") {
			const known = reviewed === locale ? {} : sources[locale];
			const { sources: next, keys } = outdated(reference, translated, known ?? {});
			sources[locale] = next;
			// A warning only: the translation still works, and may even still be right.
			if (keys.length)
				console.warn(
					`${locale}: ${keys.length} translations made from an English text that changed since` +
						(process.argv.includes("--outdated") ? "" : " (list them with --outdated)")
				);
			if (process.argv.includes("--outdated")) for (const key of keys) console.log(`  ${key}`);
		}
		if (process.argv.includes("--missing") && locale !== "en")
			for (const key of missing) console.log(`  ${key}`);
	} catch (error) {
		errors.push(`${locale}: ${String(error)}`);
	}
}

function walk(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
	);
}
let calls = 0;
function literalKeys(expression: ts.Expression): string[] {
	if (ts.isStringLiteralLike(expression)) return [expression.text];
	if (ts.isConditionalExpression(expression))
		return [...literalKeys(expression.whenTrue), ...literalKeys(expression.whenFalse)];
	if (ts.isParenthesizedExpression(expression)) return literalKeys(expression.expression);
	return [];
}
for (const file of walk(join(root, "src")).filter((file) => /\.(ts|tsx)$/.test(file))) {
	const source = ts.createSourceFile(
		file,
		readFileSync(file, "utf8"),
		ts.ScriptTarget.Latest,
		true
	);
	function visit(node: ts.Node) {
		if (
			ts.isCallExpression(node) &&
			ts.isIdentifier(node.expression) &&
			["t", "tCount"].includes(node.expression.text)
		) {
			const key = node.arguments[0];
			for (const literal of key ? literalKeys(key) : []) {
				calls++;
				const plural =
					node.expression.text === "tCount" &&
					reference.has(literal + "_one") &&
					reference.has(literal + "_other");
				if (!reference.has(literal) && !plural) {
					const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
					errors.push(`${relative(root, file)}:${line}: missing English key ${literal}`);
				}
			}
		}
		if (
			ts.isPropertyAssignment(node) &&
			node.name.getText(source) === "labelKey" &&
			ts.isStringLiteralLike(node.initializer) &&
			!reference.has(node.initializer.text)
		) {
			errors.push(`${relative(root, file)}: missing English labelKey ${node.initializer.text}`);
		}
		ts.forEachChild(node, visit);
	}
	visit(source);
}

if (!isObject(en) || reference.size === 0)
	errors.push("English source catalog must contain messages");
if (errors.length) {
	console.error(`\nTranslation check failed:\n${errors.map((error) => `- ${error}`).join("\n")}`);
	process.exit(1);
}
writeFileSync(coverageFile, JSON.stringify(coverage, null, "\t") + "\n");
writeFileSync(sourcesFile, JSON.stringify(sources, null, "\t") + "\n");
console.log(
	`Translation check passed: ${reference.size} English messages, ${calls} literal translation calls. Partial languages are allowed.`
);
