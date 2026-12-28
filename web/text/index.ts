// The words of the page that is open: each page says its language in <html lang>.
import { en } from "./en";
import { es } from "./es";

export const text = document.documentElement.lang === "en" ? en : es;

/** "{version}" and the like, inside a sentence. */
export const fill = (sentence: string, values: Record<string, string>) =>
	sentence.replace(/\{(\w+)\}/g, (_, key: string) => values[key]);
