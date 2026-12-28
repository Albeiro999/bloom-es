import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import { findNewRelease, type NewRelease } from "../updater";

const FIRST_CHECK_MS = 30_000;
const CHECK_EVERY_MS = 12 * 60 * 60_000;

/** A newer Bloom Plus on GitHub, if there is one. Asked shortly after starting and twice a day. */
export function useNewRelease(enabled: boolean): NewRelease | null {
	const [release, setRelease] = useState<NewRelease | null>(null);
	useEffect(() => {
		if (!enabled) {
			setRelease(null);
			return;
		}
		let disposed = false;
		const check = async () => {
			try {
				const found = await findNewRelease(await getVersion());
				// The same release again is no news.
				if (!disposed) setRelease((known) => (known?.version === found?.version ? known : found));
			} catch {
				// GitHub did not answer: what was known still holds.
			}
		};
		const first = setTimeout(check, FIRST_CHECK_MS);
		const every = setInterval(check, CHECK_EVERY_MS);
		return () => {
			disposed = true;
			clearTimeout(first);
			clearInterval(every);
		};
	}, [enabled]);
	return release;
}
