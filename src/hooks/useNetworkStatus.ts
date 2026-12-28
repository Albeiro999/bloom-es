import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { listen } from "../tauriEvent";

export interface NetworkStatus {
	kind: "ethernet" | "wifi" | "cellular" | "none";
	internet: boolean;
	name: string;
}

/** Changing networks cuts the connection for a moment, and that is no news. */
const OFFLINE_AFTER_MS = 4000;

/** How the PC is connected, null while it is not known, and whether it has been without internet for a while. */
export function useNetworkStatus(enabled: boolean): [NetworkStatus | null, boolean] {
	const [network, setNetwork] = useState<NetworkStatus | null>(null);
	const [offline, setOffline] = useState(false);
	useEffect(() => {
		if (!enabled) return;
		let active = true;
		const unlisten = listen<NetworkStatus>("network-status-changed", ({ payload }) =>
			setNetwork(payload)
		);
		// Asked once it is listening, so a change in between is not lost.
		unlisten
			.then(() => invoke<NetworkStatus | null>("get_network_status"))
			.then((status) => active && setNetwork(status))
			.catch(() => {});
		return () => {
			active = false;
			unlisten.then((fn) => fn());
		};
	}, [enabled]);

	const cut = network !== null && !network.internet;
	useEffect(() => {
		if (!cut) return setOffline(false);
		const timer = setTimeout(() => setOffline(true), OFFLINE_AFTER_MS);
		return () => clearTimeout(timer);
	}, [cut]);
	return [network, offline];
}
