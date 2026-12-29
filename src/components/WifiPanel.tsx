import { t, useTranslation } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "../tauriEvent";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ChevronLeft, LoaderCircle, Lock, MapPin, RefreshCw, WifiOff } from "lucide-react";
import { ConfirmButton } from "./ConfirmButton";
import { Skeleton } from "./Skeleton";
import type { WifiSecurity } from "../qr";
import "./QuickPanel.css";

interface WifiNetwork {
	ssid: string;
	signal: number;
	security: string;
	connected: boolean;
	saved: boolean;
}

interface WifiNetworkList {
	networks: WifiNetwork[];
	location_denied: boolean;
}

// Personal networks take a typed password; anything else that isn't open
// (work networks with sign-in, WEP) is handed to Windows Settings.
const PERSONAL = new Set(["wpa", "wpa2", "wpa3"]);

const ERROR_TEXT: Record<string, string> = {
	get "wrong-password"() {
		return t("ui.wifiPanel.wrongPassword");
	},
	get "password-required"() {
		return t("ui.wifiPanel.enterThePassword");
	},
	get "password-length"() {
		return t("ui.wifiPanel.wiFiPasswordsAre8To63Characters");
	},
	get unsupported() {
		return t("ui.wifiPanel.connectToThisNetworkInWindowsSettings");
	},
	get "not-found"() {
		return t("ui.wifiPanel.thisNetworkIsOutOfRange");
	},
	get timeout() {
		return t("ui.wifiPanel.couldnTConnectInTime");
	},
	get "no-adapter"() {
		return t("ui.wifiPanel.noWiFiAdapterFound");
	},
	get "location-denied"() {
		return t("ui.wifiPanel.locationAccessIsOff");
	}
};

// Lucide's Wi-Fi, from the dot outwards.
const WAVES = [
	"M12 20h.01",
	"M8.5 16.429a5 5 0 0 1 7 0",
	"M5 12.859a10 10 0 0 1 14 0",
	"M2 8.82a15 15 0 0 1 20 0"
];

/** The whole sign always shows; only what the signal reaches is lit. */
function SignalIcon({ signal }: { signal: number }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2.4"
			strokeLinecap="round"
		>
			{WAVES.map((wave, i) => (
				<path key={i} d={wave} opacity={signal >= i * 25 ? 1 : 0.28} />
			))}
		</svg>
	);
}

/** What a row opens can fall below the visible part of the list. */
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

interface WifiPanelProps {
	enabled: boolean;
	onToggle: () => void;
	onBack: () => void;
	/** To share a network as a QR code. */
	onShowQr: (network: { ssid: string; security: WifiSecurity }) => void;
	/** Keeps the notch open while a password is being typed. */
	onPinChange: (pinned: boolean) => void;
}

export function WifiPanel({ enabled, onToggle, onBack, onShowQr, onPinChange }: WifiPanelProps) {
	useTranslation();
	const [list, setList] = useState<WifiNetworkList | null>(null);
	const [scanning, setScanning] = useState(false);
	const [selected, setSelected] = useState<string | null>(null);
	// A saved network whose stored password stopped working also gets a field.
	const [askPassword, setAskPassword] = useState<string | null>(null);
	const [password, setPassword] = useState("");
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<{ ssid: string; text: string } | null>(null);
	const scanFallback = useRef<number | null>(null);
	const keyboardFor = useRef<HTMLInputElement | null>(null);

	const refresh = useCallback(async () => {
		try {
			setList(await invoke<WifiNetworkList>("wifi_list_networks"));
		} catch (e) {
			console.error("[wifi] list failed:", e);
			setList({ networks: [], location_denied: false });
		}
	}, []);

	const scan = useCallback(async () => {
		setScanning(true);
		if (scanFallback.current !== null) window.clearTimeout(scanFallback.current);
		// Results arrive as a wifi-changed event; stop the spinner regardless.
		scanFallback.current = window.setTimeout(() => setScanning(false), 8000);
		try {
			await invoke("wifi_scan");
		} catch (e) {
			console.error("[wifi] scan failed:", e);
			setScanning(false);
		}
	}, []);

	useEffect(() => {
		if (!enabled) return;
		void refresh();
		void scan();
	}, [enabled, refresh, scan]);

	useEffect(() => {
		let debounce: number | null = null;
		const unlisten = listen("wifi-changed", () => {
			if (debounce !== null) window.clearTimeout(debounce);
			debounce = window.setTimeout(() => {
				debounce = null;
				setScanning(false);
				void refresh();
			}, 250);
		});
		return () => {
			if (debounce !== null) window.clearTimeout(debounce);
			if (scanFallback.current !== null) window.clearTimeout(scanFallback.current);
			unlisten.then((f) => f());
			onPinChange(false);
		};
	}, [refresh, onPinChange]);

	// Out of reach, a network leaves with its field, which can't report its blur.
	const inReach = !!list?.networks.some((n) => n.ssid === selected);
	useEffect(() => {
		if (!inReach) onPinChange(false);
	}, [inReach, onPinChange]);

	const collapse = () => {
		setSelected(null);
		setAskPassword(null);
		setPassword("");
		setError(null);
		onPinChange(false);
	};

	const toggleRow = (ssid: string) => {
		if (selected === ssid) {
			collapse();
			return;
		}
		collapse();
		setSelected(ssid);
	};

	const connect = async (network: WifiNetwork, withPassword: boolean) => {
		setBusy(network.ssid);
		setError(null);
		try {
			await invoke("wifi_connect", {
				ssid: network.ssid,
				password: withPassword ? password : null
			});
			collapse();
		} catch (e) {
			const code = String(e);
			if (network.saved && PERSONAL.has(network.security) && !withPassword) {
				setAskPassword(network.ssid);
			}
			if (!ERROR_TEXT[code]) console.error("[wifi] connect failed:", e);
			setError({ ssid: network.ssid, text: ERROR_TEXT[code] ?? t("ui.wifiPanel.couldnTConnect") });
		} finally {
			setBusy(null);
			void refresh();
		}
	};

	const disconnect = async (network: WifiNetwork) => {
		try {
			await invoke("wifi_disconnect");
			collapse();
		} catch (e) {
			console.error("[wifi] disconnect failed:", e);
			setError({ ssid: network.ssid, text: t("ui.wifiPanel.couldnTDisconnect") });
		}
	};

	const forget = async (network: WifiNetwork) => {
		try {
			await invoke("wifi_forget", { ssid: network.ssid });
			collapse();
			void refresh();
		} catch (e) {
			if (!ERROR_TEXT[String(e)]) console.error("[wifi] forget failed:", e);
			setError({
				ssid: network.ssid,
				text: ERROR_TEXT[String(e)] ?? t("ui.wifiPanel.couldnTConnect")
			});
		}
	};

	const statusText = (n: WifiNetwork) => {
		if (busy === n.ssid) return t("ui.bluetoothPanel.connecting");
		if (n.connected) return t("notch.commandCenter.connected");
		if (n.saved) return t("ui.wifiPanel.saved");
		return n.security === "open" ? t("ui.wifiPanel.openNetwork") : t("ui.wifiPanel.secured");
	};

	const renderActions = (n: WifiNetwork) => {
		const isBusy = busy === n.ssid;
		const needsPassword = (!n.saved && PERSONAL.has(n.security)) || askPassword === n.ssid;
		const handledByWindows = !n.saved && n.security !== "open" && !PERSONAL.has(n.security);

		if (handledByWindows) {
			return (
				<div ref={reveal} className="qp-row-actions">
					<span className="qp-note">{t("ui.wifiPanel.thisNetworkNeedsASignInWindowsHandles")}</span>
					<button className="qp-btn" onClick={() => invoke("wifi_open_settings", { page: "wifi" })}>
						{t("dock.options.openSettings")}
					</button>
				</div>
			);
		}

		return (
			<div ref={reveal} className="qp-row-actions">
				<div className="qp-btn-row">
					{needsPassword && !n.connected && (
						<input
							className="qp-input"
							type="password"
							placeholder={t("ui.wifiPanel.password")}
							autoFocus
							// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive
							// typing, so the window is focused first (as the timer's edit field does).
							ref={(el) => {
								if (!el || keyboardFor.current === el) return;
								keyboardFor.current = el;
								void getCurrentWebviewWindow()
									.setFocus()
									.then(() => el.focus())
									.catch(console.error);
							}}
							onMouseDown={() => void getCurrentWebviewWindow().setFocus().catch(console.error)}
							value={password}
							readOnly={isBusy}
							onChange={(e) => setPassword(e.target.value)}
							onFocus={() => onPinChange(true)}
							onBlur={() => onPinChange(false)}
							onKeyDown={(e) => {
								e.stopPropagation();
								if (e.key === "Enter" && password) void connect(n, true);
								if (e.key === "Escape") collapse();
							}}
						/>
					)}
					{n.connected ? (
						<button className="qp-btn" onClick={() => void disconnect(n)}>
							{t("ui.bluetoothPanel.disconnect")}
						</button>
					) : (
						<button
							className="qp-btn primary"
							disabled={isBusy || (needsPassword && !password)}
							onClick={() => void connect(n, needsPassword)}
						>
							{isBusy ? <LoaderCircle className="qp-spin" /> : t("ui.bluetoothPanel.connect")}
						</button>
					)}
					{(n.connected || n.saved) && (n.security === "open" || PERSONAL.has(n.security)) && (
						<button
							className="qp-btn"
							onClick={() =>
								onShowQr({ ssid: n.ssid, security: n.security === "open" ? "nopass" : "WPA" })
							}
						>
							QR
						</button>
					)}
					{n.saved && (
						<ConfirmButton
							label={t("ui.wifiPanel.forget")}
							confirm={t("ui.wifiPanel.forgetConfirm")}
							warning={t("ui.wifiPanel.forgetWarning")}
							disabled={isBusy}
							onConfirm={() => void forget(n)}
						/>
					)}
				</div>
			</div>
		);
	};

	const renderBody = () => {
		if (!enabled)
			return (
				<div className="qp-empty">
					<WifiOff />
					{t("ui.wifiPanel.wiFiIsOff")}
				</div>
			);
		if (list?.location_denied) {
			return (
				<div className="qp-empty">
					<MapPin />
					<span>{t("ui.wifiPanel.windowsOnlyListsWiFiNetworksForAppsWithLocation")}</span>
					<button
						className="qp-btn"
						onClick={() => invoke("wifi_open_settings", { page: "location" })}
					>
						{t("ui.wifiPanel.locationSettings")}
					</button>
				</div>
			);
		}
		if (list === null || (list.networks.length === 0 && scanning)) {
			return <Skeleton rows={4} label={t("ui.wifiPanel.lookingForNetworks")} />;
		}
		if (list.networks.length === 0) {
			return <div className="qp-empty">{t("ui.wifiPanel.noNetworksFound")}</div>;
		}
		return (
			<ul className="qp-list">
				{list.networks.map((n) => {
					const expanded = selected === n.ssid;
					return (
						<li
							key={n.ssid}
							className={`qp-row ${expanded ? "expanded" : ""} ${n.connected ? "active" : ""}`}
						>
							<button
								className="qp-row-main"
								onClick={() => toggleRow(n.ssid)}
								aria-expanded={expanded}
							>
								<span className="qp-row-icon">
									<SignalIcon signal={n.signal} />
								</span>
								<span className="qp-row-text">
									<span className="qp-row-name">{n.ssid}</span>
									<span className="qp-row-sub">{statusText(n)}</span>
								</span>
								{n.security !== "open" && <Lock className="qp-row-badge" />}
							</button>
							{expanded && renderActions(n)}
							{error?.ssid === n.ssid && <div className="qp-error">{error.text}</div>}
						</li>
					);
				})}
			</ul>
		);
	};

	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				<button
					className="qp-icon-btn qp-back"
					onClick={onBack}
					aria-label={t("ui.bluetoothPanel.backToControls")}
				>
					<ChevronLeft />
				</button>
				<span className="qp-title">Wi-Fi</span>
				<button
					className="qp-icon-btn"
					onClick={() => void scan()}
					disabled={!enabled || scanning}
					aria-label={t("ui.wifiPanel.scanForNetworks")}
				>
					<RefreshCw className={scanning ? "qp-spin" : ""} />
				</button>
				<button
					className={`qp-switch ${enabled ? "on" : ""}`}
					role="switch"
					aria-checked={enabled}
					aria-label={t("notch.commandCenter.wifi")}
					onClick={onToggle}
				>
					<span />
				</button>
			</div>
			<div className="qp-body">{renderBody()}</div>
			<button className="qp-footer" onClick={() => invoke("wifi_open_settings", { page: "wifi" })}>
				{t("ui.wifiPanel.moreWiFiSettings")}
			</button>
		</div>
	);
}
