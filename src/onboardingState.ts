/** The look a new user can start from. */
export type OnboardingStyle = "minimal" | "colorful" | "full";

export const ONBOARDING_STYLES: Record<OnboardingStyle, Record<string, string>> = {
	// As it comes from the factory.
	minimal: {
		"bloom-dock-icon-style": "system",
		"bloom-search-enabled": "false",
		"bloom-notch-notes-enabled": "false",
		"bloom-notch-clipboard-enabled": "false",
		"bloom-reminders-enabled": "false",
		"bloom-notch-weather-enabled": "false",
		"bloom-dock-lens": "false"
	},
	colorful: {
		"bloom-dock-icon-style": "bloom",
		"bloom-dock-icon-tone": "color",
		"bloom-edge-shine-enabled": "true",
		"bloom-theme-color": "#a78bfa",
		"bloom-theme-saturation": "0.42",
		"bloom-theme-brightness": "0.15",
		// Last: the theme is painted when the mode arrives.
		"bloom-theme-mode": "custom"
	},
	full: {
		"bloom-search-enabled": "true",
		"bloom-notch-notes-enabled": "true",
		"bloom-notch-clipboard-enabled": "true",
		"bloom-reminders-enabled": "true",
		"bloom-notch-weather-enabled": "true",
		"bloom-dock-lens": "true"
	}
};

/** What the first steps read and change, with its value when it was never set. */
export const ONBOARDING_DEFAULTS: Record<string, string> = {
	...ONBOARDING_STYLES.minimal,
	"bloom-dock-icon-tone": "color",
	"bloom-edge-shine-enabled": "true",
	"bloom-theme-color": "#007aff",
	"bloom-theme-saturation": "0.5",
	"bloom-theme-brightness": "0.15",
	"bloom-theme-mode": "dark",
	"bloom-notch-mode": "fixed",
	"bloom-dock-mode": "smart",
	"bloom-search-hotkey": "alt+space",
	"bloom-status-widgets": '{"left":["weather"],"right":["battery"]}'
};

/** The settings in use, for the keys of `ONBOARDING_DEFAULTS`. */
export function onboardingValues(settings: Record<string, unknown>): Record<string, string> {
	return Object.fromEntries(
		Object.entries(ONBOARDING_DEFAULTS).map(([key, fallback]) => [
			key,
			// "auto-hide" is what older versions called "smart".
			String(settings[key] ?? fallback).replace("auto-hide", "smart")
		])
	);
}

/** The style those settings are, or null when they are the user's own mix. */
export function styleOf(values: Record<string, string>): OnboardingStyle | null {
	const styles = Object.entries(ONBOARDING_STYLES) as [OnboardingStyle, Record<string, string>][];
	return (
		styles.find(([, style]) =>
			Object.entries(style).every(([key, value]) => values[key] === value)
		)?.[0] ?? null
	);
}

/**
 * What choosing `style` changes. `undo` is what the style chosen before had
 * replaced: it goes back first, so nothing of that style is left behind.
 * Returns the settings to save and the `undo` of this one.
 */
export function styleChanges(
	style: OnboardingStyle,
	values: Record<string, string>,
	undo: Record<string, string>
): { changes: Record<string, string>; undo: Record<string, string> } {
	const before = { ...values, ...undo };
	const wanted = { ...undo, ...ONBOARDING_STYLES[style] };
	return {
		changes: Object.fromEntries(
			Object.entries(wanted).filter(([key, value]) => values[key] !== value)
		),
		undo: Object.fromEntries(Object.keys(ONBOARDING_STYLES[style]).map((key) => [key, before[key]]))
	};
}
