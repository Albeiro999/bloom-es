// Reminders typed in the other languages of Bloom, said in the words `readDraft` knows.
// Everything is compared with `plain`: no capitals, no accents.
import { plain } from "./search/math";

type Swap = (pattern: string, by: (match: RegExpExecArray) => string | null) => void;
type Pairs = [theirs: string, ours: string][];

interface Words {
	today: string;
	tomorrow: string;
	afterTomorrow: string;
	/** Before an hour, and what may follow its number. */
	at: string;
	oClock: string;
	/** "e meia" is half past. */
	half: string;
	noon: string;
	midnight: string;
	/** After an hour or a day: "da tarde", "domani mattina". */
	parts: Pairs;
	/** On their own: "à tarde", "утром". */
	partsAlone: Pairs;
	thisParts: Pairs;
	and: string;
	every: string;
	in: string;
	one: string;
	units: Pairs;
	/** Before a weekday and after it. */
	on: string;
	next: string;
	/** Sunday first. */
	weekdays: string[];
	/** Of these, the ones that are also something else ("segunda parcela"). */
	unsure?: string;
	date: string;
	nextWeek: string;
	nextMonth: string;
}

const DAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const MONTHS =
	"enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(
		" "
	);

const PT: Words = {
	today: "hoje",
	tomorrow: "amanha",
	afterTomorrow: "depois de amanha",
	at: "as?",
	oClock: "h(?:s|rs|oras?)?",
	half: "e meia",
	noon: "(?:ao )?meio[- ]dia",
	midnight: "(?:a )?meia[- ]noite",
	parts: [
		["(?:da|de|pela) manha", "manana"],
		["(?:da|de|a|pela) tarde", "tarde"],
		["(?:da|de|a) noite", "noche"],
		["(?:da|de) madrugada", "madrugada"]
	],
	partsAlone: [
		["(?:de|pela) manha", "manana"],
		["(?:a|de|pela) tarde", "tarde"],
		["(?:a|de) noite", "noche"]
	],
	thisParts: [
		["(?:esta|nesta) manha", "manana"],
		["(?:nesta) tarde", "tarde"],
		["(?:esta|nesta) noite", "noche"]
	],
	and: "e",
	every: "(?:a )?cada|tod[oa]s?(?: [oa]s?)?",
	in: "em|daqui a|dentro de",
	one: "uma?",
	units: [
		["minutos?|min", "minutos"],
		["horas?|h", "horas"],
		["dias?", "dias"],
		["semanas?", "semanas"],
		["mes(?:es)?", "meses"]
	],
	on: "(?:(?:na|no|nesta|neste|proxim[ao])\\s+)",
	next: "que vem|proxim[ao]",
	weekdays: [
		"domingos?",
		"segundas?(?:-feiras?)?",
		"tercas?(?:-feiras?)?",
		"quartas?(?:-feiras?)?",
		"quintas?(?:-feiras?)?",
		"sextas?(?:-feiras?)?",
		"sabados?"
	],
	unsure: "(?:segund|terc|quart|quint|sext)as?",
	date: "(?:(?:no|em) )?(?:dia )?",
	nextWeek: "(?:na )?(?:semana que vem|proxima semana)",
	nextMonth: "(?:no )?(?:mes que vem|proximo mes)"
};

const WORDS: Record<string, Words> = {
	"pt-BR": PT,
	"pt-PT": PT,
	it: {
		today: "oggi",
		tomorrow: "domani",
		afterTomorrow: "dopodomani|dopo domani",
		at: "alle(?: ore)?|all['’]|ore",
		oClock: "h",
		half: "e mezz[ao]",
		noon: "(?:a )?mezzogiorno",
		midnight: "(?:a )?mezzanotte",
		parts: [
			["(?:di |del )?mattin[ao]", "manana"],
			["(?:di |del )?pomeriggio", "tarde"],
			["(?:di |della )?sera", "noche"],
			["(?:di |della )?notte", "noche"]
		],
		partsAlone: [
			["(?:di|la) mattina", "manana"],
			["(?:di|nel|il) pomeriggio", "tarde"],
			["(?:di|la) sera", "noche"]
		],
		thisParts: [
			["stamattina|stamani|questa mattina", "manana"],
			["questo pomeriggio", "tarde"],
			["stasera|stanotte|questa sera", "noche"]
		],
		and: "e",
		every: "ogni|tutt[ie] (?:i|gli|le)",
		in: "tra|fra",
		one: "un[ao]?",
		units: [
			["minut[oi]|min", "minutos"],
			["or[ae]", "horas"],
			["giorn[oi]", "dias"],
			["settiman[ae]", "semanas"],
			["mes[ei]", "meses"]
		],
		on: "(?:(?:il|la|di|questo|questa|prossim[oa])\\s+)",
		next: "prossim[oa]",
		weekdays: [
			"domeni(?:ca|che)",
			"lunedi",
			"martedi",
			"mercoledi",
			"giovedi",
			"venerdi",
			"sabat[oi]"
		],
		date: "(?:il |l['’])?",
		nextWeek: "(?:la )?(?:settimana prossima|prossima settimana)",
		nextMonth: "(?:il )?(?:mese prossimo|prossimo mese)"
	},
	fr: {
		today: "aujourd['’]hui",
		tomorrow: "demain",
		afterTomorrow: "apres[- ]demain",
		at: "a|vers",
		oClock: "h(?:eures?)?",
		half: "et demie",
		noon: "(?:a )?midi",
		midnight: "(?:a )?minuit",
		parts: [
			["(?:du )?matin", "manana"],
			["(?:de l['’])?apres[- ]midi", "tarde"],
			["(?:du )?soir", "noche"]
		],
		partsAlone: [
			["le matin", "manana"],
			["l['’]apres[- ]midi", "tarde"],
			["le soir", "noche"]
		],
		thisParts: [
			["ce matin", "manana"],
			["cet(?:te)? apres[- ]midi", "tarde"],
			["ce soir|cette nuit", "noche"]
		],
		and: "et",
		every: "chaque|tou(?:s|tes) les",
		in: "dans|d['’]ici",
		one: "une?",
		units: [
			["minutes?|min", "minutos"],
			["heures?|h", "horas"],
			["jours?", "dias"],
			["semaines?", "semanas"],
			["mois", "meses"]
		],
		on: "(?:(?:le|ce)\\s+)",
		next: "prochain",
		weekdays: [
			"dimanches?",
			"lundis?",
			"mardis?",
			"mercredis?",
			"jeudis?",
			"vendredis?",
			"samedis?"
		],
		date: "(?:le )?",
		nextWeek: "(?:la )?semaine prochaine",
		nextMonth: "(?:le )?mois prochain"
	},
	ru: {
		today: "сегодня",
		tomorrow: "завтра",
		afterTomorrow: "послезавтра",
		at: "в|к",
		oClock: "ч(?:ас(?:а|ов)?)?",
		half: "с половинои",
		noon: "(?:в )?полдень",
		midnight: "(?:в )?полночь",
		parts: [
			["утра|утром", "manana"],
			["дня|днем", "tarde"],
			["вечера|вечером", "noche"],
			["ночи|ночью", "madrugada"]
		],
		partsAlone: [
			["утром", "manana"],
			["днем", "tarde"],
			["вечером", "noche"]
		],
		thisParts: [],
		and: "и",
		every: "кажд(?:ыи|ую|ое|ые)|по",
		in: "через",
		one: "один|одну",
		units: [
			["минут[уы]?|мин", "minutos"],
			["час(?:а|ов)?", "horas"],
			["день|дня|днеи", "dias"],
			["недел[юиь]|недель", "semanas"],
			["месяц(?:а|ев)?", "meses"]
		],
		on: "(?:(?:в|во|к)\\s+(?:следующ(?:ии|ую|ее)\\s+)?)",
		next: "(?!)",
		weekdays: [
			"воскресень(?:е|ям)",
			"понедельник(?:ам)?",
			"вторник(?:ам)?",
			"сред(?:а|у|ам)",
			"четверг(?:ам)?",
			"пятниц(?:а|у|ам)",
			"суббот(?:а|у|ам)"
		],
		date: "",
		nextWeek: "на следующеи неделе",
		nextMonth: "в следующем месяце"
	}
};

const PART: Record<string, string> = {
	manana: "mañana",
	tarde: "tarde",
	noche: "noche",
	madrugada: "madrugada"
};

const monthsOf = (locale: string) =>
	MONTHS.map((_, month) =>
		// With the day, as Russian changes the word: "5 января".
		plain(
			new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" })
				.formatToParts(new Date(2026, month, 5))
				.find(({ type }) => type === "month")!.value
		)
	);
const months: Record<string, string[]> = {};

/** Rewrites what a text in `locale` says about time. `raw` is a match as it was typed. */
export function sayInKnownWords(
	locale: string,
	swap: Swap,
	raw: (match: RegExpExecArray) => string
) {
	const words = WORDS[locale];
	if (!words) return;
	const any = (pairs: Pairs) => pairs.map(([theirs]) => theirs).join("|");
	const ours = (pairs: Pairs, said: string) =>
		pairs.find(([theirs]) => new RegExp(`^(?:${theirs})$`).test(said))?.[1] ?? "";
	const { today, tomorrow, at, oClock, parts, partsAlone, thisParts, units } = words;
	const weekday = words.weekdays.join("|");
	const dayOf = (said: string) =>
		DAYS[words.weekdays.findIndex((names) => new RegExp(`^(?:${names})$`).test(said))];

	for (const [theirs, part] of thisParts) swap(theirs, () => `esta ${PART[part]}`);
	swap(`(?:${today})\\s+(${any(parts)})`, (m) => `esta ${PART[ours(parts, m[1])]}`);
	swap(words.noon, () => "al mediodia");
	swap(words.midnight, () => "a medianoche");
	swap(
		`(${words.and}\\s+)?(?:${at})\\s?(\\d{1,2})(?:[:.hч]\\s?([0-5]\\d))?(\\s?(?:${oClock}))?(\\s+${words.half})?(?:\\s+(${any(parts)}))?(?![:.]?\\d)`,
		(m) => {
			const [, and, hour, minute, unit, half, part] = m;
			// "comprar as 3 caixas", "donner à 3 amis".
			const bare = !minute && !unit && !half && !part;
			if (bare && (locale === "fr" || (PT === words && !/[àáÀÁ]/.test(raw(m))))) return null;
			// "8h" is eight in the morning.
			const time = unit || /\dh/.test(m[0]) || locale === "fr" ? hour.padStart(2, "0") : hour;
			const of = part ? ` de la ${PART[ours(parts, part)]}` : "";
			return `${and ? "y " : ""}a las ${part ? hour : time}${minute ? `:${minute}` : half ? ":30" : ""}${of}`;
		}
	);
	swap(words.afterTomorrow, () => "pasado mañana");
	swap(tomorrow, () => "mañana");
	swap(today, () => "hoy");

	swap(`(?:${words.every})\\s+(${weekday})`, (m) => `cada ${dayOf(m[1])}`);
	swap(`(?:${words.every})\\s+(?:(\\d{1,3})\\s+)?(${any(units)})`, (m) => {
		const unit = ours(units, m[2]);
		if (m[1]) return `cada ${m[1]} ${unit}`;
		return (
			{
				horas: "cada hora",
				dias: "cada dia",
				semanas: "cada semana",
				meses: "cada mes"
			}[unit] ?? null
		);
	});
	swap(
		`(?:${words.in})\\s+(?:(\\d{1,3})|(?:${words.one}))?\\s?(${any(units)})`,
		(m) => `en ${m[1] ?? 1} ${ours(units, m[2])}`
	);
	if (locale === "ru") swap("через полчаса", () => "en 30 minutos");
	if (locale === "it")
		swap("(?:tra|fra) (?:mezz['’]ora|un['’]ora)", (m) =>
			/mezz/.test(m[0]) ? "en 30 minutos" : "en 1 horas"
		);
	if (locale === "fr") swap("dans une demi-heure", () => "en 30 minutos");
	if (words === PT) swap("(?:em|daqui a) meia hora", () => "en 30 minutos");

	swap(`(${words.on})?(${weekday})(?:\\s+(${words.next}))?(?!\\s+(?:de cada))`, (m) => {
		const alone = !m[1] && !m[3] && words.unsure && new RegExp(`^(?:${words.unsure})$`).test(m[2]);
		const hour = /^\s+a las \d/.test(plain(m.input).slice(m.index + m[0].length));
		return alone && !hour ? null : `el ${dayOf(m[2])}`;
	});
	const named = `(?:${DAYS.join("|")})`;
	swap(`((?:el|cada) ${named})\\s+${words.and}(?=\\s+(?:el|cada) ${named}\\b)`, (m) => `${m[1]} y`);

	const names = (months[locale] ??= monthsOf(locale));
	swap(
		`${words.date}(\\d{1,2})(?:er|º|°|o)?\\s+(?:de\\s+)?(${names.join("|")})`,
		(m) => `el ${m[1]} de ${MONTHS[names.indexOf(m[2])]}`
	);
	swap(words.nextWeek, () => "la próxima semana");
	swap(words.nextMonth, () => "el próximo mes");
	swap(partsAlone.map(([theirs]) => `(?:${theirs})`).join("|"), (m) => {
		const part = ours(partsAlone, m[0].trim());
		return part ? `por la ${PART[part]}` : null;
	});
	swap(
		`(?<=\\b(?:hoy|manana|${DAYS.join("|")}) )(${any(parts)})`,
		(m) => `por la ${PART[ours(parts, m[1])]}`
	);
}

const OTHERS = "pt fr it ru de nl pl tr uk vi sv ja zh ko hi".split(" ");
let foreign: RegExp | undefined;

/** Whether the text names a day in a language that is not read: "morgen um 18 Uhr",
 * "明日18時". Its hour alone would be today's. */
export function namesForeignDay(text: string): boolean {
	if (!foreign) {
		const known = new Set("sabado domingo lunes martes jueves viernes".split(" "));
		const inside: string[] = [];
		const whole: string[] = [];
		for (const locale of OTHERS) {
			const near = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
			const names = new Intl.DateTimeFormat(locale, { weekday: "long" });
			const said = [1, 2].map((days) => near.format(days, "day"));
			for (let day = 1; day <= 7; day++) said.push(names.format(new Date(2026, 1, day)));
			for (const word of said.map(plain)) {
				if (/\d/.test(word) || known.has(word)) continue;
				if (/[\u0900-\u097f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(word)) inside.push(word);
				// "Dom" and "mar" are too short to tell.
				else if (word.length > 4) whole.push(word);
			}
		}
		foreign = new RegExp(
			`${inside.join("|")}|(?<![\\p{L}\\p{N}])(?:${whole.join("|")})(?![\\p{L}\\p{N}])`,
			"u"
		);
	}
	return foreign.test(plain(text));
}
