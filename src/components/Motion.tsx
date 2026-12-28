import { LazyMotion, MotionConfig, domAnimation } from "framer-motion";
import type { ReactNode } from "react";

/** What every `m.*` element needs around it. Without layout nor drag, which weigh more
 * than everything else: `useFlip` and `iconDrag.ts` do that part. */
export function Motion({ children }: { children: ReactNode }) {
	return (
		<LazyMotion features={domAnimation} strict>
			<MotionConfig reducedMotion="user">{children}</MotionConfig>
		</LazyMotion>
	);
}
