import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

/** What the first steps are showing: one surface, both or none. */
export type OnboardingSurface = "island" | "dock" | "both" | "none";

/** Keep the real surface visible while the first steps talk about it. */
export function useOnboardingReveal(surface: "island" | "dock") {
	const [revealed, setRevealed] = useState(false);
	useEffect(() => {
		const unlisten = listen<OnboardingSurface>("onboarding-surface", ({ payload }) => {
			setRevealed(payload === surface || payload === "both");
		});
		return () => {
			void unlisten.then((stop) => stop());
		};
	}, [surface]);
	return revealed;
}
