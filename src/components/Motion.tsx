import { LazyMotion, MotionConfig, domAnimation } from "framer-motion";
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from "react";
import { subscribeSetting } from "../hooks/settingsBus";
import { RECIPE_KEY, hydrateLook, readRecipe } from "../lookEngine";
import { MOTION_KEY, isStill, springsOf } from "../motion";
import "./Motion.css";

const subscribe = (changed: () => void) => {
	const stops = [RECIPE_KEY, MOTION_KEY].map((key) => subscribeSetting(key, changed));
	return () => stops.forEach((stop) => stop());
};
const profileNow = () => readRecipe().motion;

/** What every `m.*` element needs around it. Without layout nor drag, which weigh more
 * than everything else: `useFlip` and `iconDrag.ts` do that part. */
export function Motion({ children }: { children: ReactNode }) {
	const profile = useSyncExternalStore(subscribe, profileNow);
	// Before the first paint: `initTheme` runs in an effect, after it.
	useLayoutEffect(() => hydrateLook(), []);
	return (
		<LazyMotion features={domAnimation} strict>
			<MotionConfig
				reducedMotion={isStill(profile) ? "always" : "user"}
				// Only for what does not say its own. In `normal`, Framer Motion's.
				transition={profile === "normal" ? undefined : springsOf(profile).box}
			>
				{children}
			</MotionConfig>
		</LazyMotion>
	);
}
