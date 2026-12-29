import { saveSettings } from "../saveSettings";
import { hexToHsl } from "../theme";

/** The values that make up a look: the same ones the rows of Appearance change. */
export interface Look {
	mode: string;
	color: string;
	saturation: number;
	brightness: number;
	opacity: number;
	blur: number;
	animated: string;
}

export interface Theme {
	id: string;
	/** The name of a place, the same in every language. */
	name: string;
	look: Partial<Look>;
	/** Not one of Bolivia: the gallery shows it apart. */
	world?: true;
}

// The color gives the glass its hue, and stands out on it: it is also the accent.
const place = (
	id: string,
	name: string,
	color: string,
	saturation: number,
	brightness: number,
	opacity: number,
	blur: number,
	animated = "off"
): Theme => ({
	id,
	name,
	look: { mode: "custom", color, saturation, brightness, opacity, blur, animated }
});

/** Bloom as it comes, six places of Bolivia, and one of each other continent. */
export const THEMES: readonly Theme[] = [
	{ id: "bloom", name: "Bloom", look: { mode: "dark", opacity: 0.8, blur: 20, animated: "off" } },
	place("uyuni", "Salar de Uyuni", "#3A80AE", 0.26, 0.9, 0.9, 26),
	place("illimani", "Illimani", "#7FA4D6", 0.45, 0.24, 0.8, 22),
	place("titicaca", "Titicaca", "#38A3DE", 0.7, 0.2, 0.8, 20, "aurora"),
	place("yungas", "Yungas", "#4FB06B", 0.55, 0.2, 0.8, 18),
	place("colorada", "Laguna Colorada", "#EC4C8A", 0.75, 0.22, 0.8, 18, "pulse"),
	place("tiwanaku", "Tiwanaku", "#D9974F", 0.5, 0.26, 0.85, 16),
	{ ...place("fuji", "Fuji", "#C4527E", 0.5, 0.92, 0.88, 24), world: true },
	{ ...place("serengeti", "Serengeti", "#DDB43A", 0.42, 0.15, 0.85, 16), world: true },
	{ ...place("santorini", "Santorini", "#1F5FC4", 0.6, 0.97, 0.92, 20), world: true },
	{ ...place("uluru", "Uluru", "#F0683C", 0.62, 0.17, 0.82, 18), world: true },
	{ ...place("moraine", "Moraine Lake", "#35CFC8", 0.7, 0.16, 0.8, 22, "aurora"), world: true },
	{ ...place("antarctica", "Antarctica", "#0E8AA3", 0.38, 0.87, 0.82, 30), world: true }
];

/** Whether everything a theme sets is as it leaves it. */
export function isActive({ look }: Pick<Theme, "look">, now: Look): boolean {
	return Object.entries(look).every(
		([key, value]) => String(now[key as keyof Look]).toLowerCase() === String(value).toLowerCase()
	);
}

let last = 0;
let saving = Promise.resolve();

/**
 * Saves a look, the mode at the end: by then its color is in place. When
 * another one is chosen meanwhile, this one is left out.
 */
export function applyLook(
	{ mode, ...values }: Partial<Look>,
	save: (entries: Record<string, string>) => Promise<unknown> = saveSettings
): Promise<void> {
	const turn = ++last;
	const saved = saving.then(async () => {
		if (turn !== last) return;
		await save(
			Object.fromEntries(
				Object.entries({ ...values, mode }).map(([key, value]) => [
					`bloom-theme-${key}`,
					String(value)
				])
			)
		);
	});
	saving = saved.catch(() => {});
	return saved;
}

/** The colors a card needs to show a look. */
export interface Paint {
	glass: string;
	ink: string;
	accent: string;
}

/** The colors theme.ts gives a look. */
export function paintOf({ look }: Theme): Paint {
	const { mode, color = "#007aff", saturation = 0, brightness = 0, opacity = 1 } = look;
	const light = mode === "custom" && brightness > 0.55;
	return {
		glass:
			mode === "custom"
				? `hsl(${hexToHsl(color).h} ${saturation * 100}% ${brightness * 100}% / ${opacity})`
				: `rgb(0 0 0 / ${opacity})`,
		ink: light ? "#1c1c1e" : "#fff",
		accent: color
	};
}

/** The user's own look, set aside when a theme takes its place. */
export interface OwnLook {
	look: Look;
	paint: Paint;
}

// Without the "bloom-" prefix: it is not a setting, and never leaves this window.
const OWN_KEY = "own-look";

export function ownLook(): OwnLook | null {
	try {
		const own = JSON.parse(localStorage.getItem(OWN_KEY) ?? "null") as OwnLook | null;
		return own?.look?.mode && own.paint ? own : null;
	} catch {
		return null;
	}
}

export function keepOwnLook(own: OwnLook) {
	localStorage.setItem(OWN_KEY, JSON.stringify(own));
}
