import { t, useTranslation } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "../tauriEvent";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import {
	Bluetooth,
	BluetoothOff,
	ChevronLeft,
	Gamepad2,
	Headphones,
	Keyboard,
	Laptop,
	LoaderCircle,
	Mouse,
	Plus,
	Smartphone,
	Speaker,
	Watch
} from "lucide-react";
import { ConfirmButton } from "./ConfirmButton";
import { Skeleton } from "./Skeleton";
import { deviceArtFor } from "../devices/deviceArtFor";
import { DEVICE_LOOKS, deviceLookFor, setDeviceLook } from "../devices/deviceLooks";
import "./QuickPanel.css";

interface BtDevice {
	id: string;
	name: string;
	kind: string;
	form: string | null;
	connected: boolean;
	battery: number | null;
	can_connect: boolean;
}

interface BtNearbyDevice {
	id: string;
	name: string;
	kind: string;
}

interface BtPairingRequest {
	id: string;
	kind: "confirm" | "display" | "provide";
	pin: string | null;
}

const PIN_SLOT = "\0";

/** A sentence with its PIN standing out, wherever the language puts it. */
function withPin(sentence: string, pin: string | null) {
	const [before, after] = sentence.split(PIN_SLOT);
	return (
		<>
			{before}
			<strong className="qp-pin">{pin}</strong>
			{after}
		</>
	);
}

const ERROR_TEXT: Record<string, string> = {
	get "not-found"() {
		return t("ui.bluetoothPanel.refreshAndTryAgain");
	},
	get unsupported() {
		return t("ui.bluetoothPanel.bloomCanConnectHeadphonesAndSpeakersOnly");
	},
	get timeout() {
		return t("ui.bluetoothPanel.theDeviceDidnTAnswerInTime");
	},
	get cancelled() {
		return t("ui.bluetoothPanel.pairingWasCancelled");
	},
	get failed() {
		return t("ui.bluetoothPanel.couldnTPairWithThisDevice");
	},
	get "not-ready"() {
		return t("ui.bluetoothPanel.putTheDeviceInPairingModeFirst");
	}
};

const errorText = (e: unknown) => {
	const known = ERROR_TEXT[String(e)];
	if (known) return known;
	console.error("[bluetooth] unknown error:", e);
	return t("ui.bluetoothPanel.couldnTPairWithThisDevice");
};

function KindIcon({ kind, form }: { kind: string; form?: string | null }) {
	switch (kind) {
		case "audio":
			return form === "speaker" ? <Speaker /> : <Headphones />;
		case "phone":
			return <Smartphone />;
		case "computer":
			return <Laptop />;
		case "keyboard":
			return <Keyboard />;
		case "mouse":
			return <Mouse />;
		case "gamepad":
			return <Gamepad2 />;
		case "wearable":
			return <Watch />;
		default:
			return <Bluetooth />;
	}
}

const LOW_BATTERY = 20;

/** What a row opens can fall below the visible part of the list. */
const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

interface BluetoothPanelProps {
	enabled: boolean;
	onToggle: () => void;
	onBack: () => void;
	/** Keeps the notch open while a pairing is in progress. */
	onPinChange: (pinned: boolean) => void;
}

export function BluetoothPanel({ enabled, onToggle, onBack, onPinChange }: BluetoothPanelProps) {
	useTranslation();
	const [devices, setDevices] = useState<BtDevice[] | null>(null);
	const [selected, setSelected] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<{ id: string; text: string } | null>(null);
	// "Add device" mode lists nearby devices instead of paired ones.
	const [adding, setAdding] = useState(false);
	const [nearby, setNearby] = useState<BtNearbyDevice[]>([]);
	const [pairing, setPairing] = useState<string | null>(null);
	const [prompt, setPrompt] = useState<BtPairingRequest | null>(null);
	const [pin, setPin] = useState("");
	const keyboardFor = useRef<HTMLInputElement | null>(null);
	// Bumped when a device's look is picked, so its row shows the new pick.
	const [, setLooksVersion] = useState(0);

	const refresh = useCallback(async () => {
		try {
			setDevices(await invoke<BtDevice[]>("bluetooth_list_devices"));
		} catch (e) {
			console.error("[bluetooth] list failed:", e);
			setDevices([]);
		}
	}, []);

	useEffect(() => {
		if (enabled) void refresh();
	}, [enabled, refresh]);

	useEffect(() => {
		let debounce: number | null = null;
		const unlistenChanged = listen("bluetooth-changed", () => {
			if (debounce !== null) window.clearTimeout(debounce);
			debounce = window.setTimeout(() => {
				debounce = null;
				void refresh();
			}, 300);
		});
		const unlistenNearby = listen<BtNearbyDevice[]>("bluetooth-nearby", (e) =>
			setNearby(e.payload)
		);
		const unlistenPrompt = listen<BtPairingRequest>("bluetooth-pairing-request", (e) => {
			setPin("");
			setPrompt(e.payload);
		});
		return () => {
			if (debounce !== null) window.clearTimeout(debounce);
			unlistenChanged.then((f) => f());
			unlistenNearby.then((f) => f());
			unlistenPrompt.then((f) => f());
			onPinChange(false);
		};
	}, [refresh, onPinChange]);

	// Look for pairable devices only while the add view is showing.
	useEffect(() => {
		if (!adding || !enabled) return;
		setNearby([]);
		invoke("bluetooth_discovery", { active: true }).catch((e) =>
			console.error("[bluetooth] discovery failed:", e)
		);
		return () => {
			invoke("bluetooth_discovery", { active: false }).catch(() => {});
		};
	}, [adding, enabled]);

	const toggleRow = (id: string) => {
		setError(null);
		setSelected(selected === id ? null : id);
	};

	const setConnected = async (device: BtDevice, connected: boolean) => {
		setBusy(device.id);
		setError(null);
		try {
			await invoke("bluetooth_set_connected", { id: device.id, connected });
		} catch (e) {
			setError({ id: device.id, text: errorText(e) });
		} finally {
			setBusy(null);
			void refresh();
		}
	};

	const remove = async (device: BtDevice) => {
		setBusy(device.id);
		try {
			await invoke("bluetooth_unpair", { id: device.id });
			setSelected(null);
		} catch (e) {
			setError({ id: device.id, text: errorText(e) });
		} finally {
			setBusy(null);
			void refresh();
		}
	};

	const pair = async (device: BtNearbyDevice) => {
		setPairing(device.id);
		setPrompt(null);
		setError(null);
		onPinChange(true);
		try {
			await invoke("bluetooth_pair", { id: device.id });
			setAdding(false);
			void refresh();
		} catch (e) {
			setError({ id: device.id, text: errorText(e) });
		} finally {
			setPairing(null);
			setPrompt(null);
			onPinChange(false);
		}
	};

	const answer = (accept: boolean) => {
		invoke("bluetooth_pairing_respond", { accept, pin: accept ? pin : null }).catch(() => {});
		setPrompt(null);
	};

	const statusText = (d: BtDevice) => {
		if (busy === d.id)
			return d.connected ? t("ui.bluetoothPanel.disconnecting") : t("ui.bluetoothPanel.connecting");
		return d.connected ? t("notch.commandCenter.connected") : t("notch.commandCenter.notConnected");
	};

	const renderPrompt = () => {
		if (!prompt) return null;
		if (prompt.kind === "display") {
			return (
				<span className="qp-note">
					{withPin(t("ui.bluetoothPanel.typePin", { pin: PIN_SLOT }), prompt.pin)}
				</span>
			);
		}
		if (prompt.kind === "confirm") {
			return (
				<>
					<span className="qp-note">
						{withPin(t("ui.bluetoothPanel.deviceShowsPin", { pin: PIN_SLOT }), prompt.pin)}
					</span>
					<div className="qp-btn-row">
						<button className="qp-btn primary" onClick={() => answer(true)}>
							{t("ui.bluetoothPanel.yesPair")}
						</button>
						<button className="qp-btn" data-escape="" onClick={() => answer(false)}>
							{t("ui.bluetoothPanel.no")}
						</button>
					</div>
				</>
			);
		}
		return (
			<>
				<input
					className="qp-input"
					placeholder={t("ui.bluetoothPanel.pinShownOnTheDevice")}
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
					value={pin}
					onChange={(e) => setPin(e.target.value)}
					onKeyDown={(e) => {
						e.stopPropagation();
						if (e.key === "Enter" && pin) answer(true);
						if (e.key === "Escape") answer(false);
					}}
				/>
				<div className="qp-btn-row">
					<button className="qp-btn primary" disabled={!pin} onClick={() => answer(true)}>
						{t("ui.bluetoothPanel.pair")}
					</button>
					<button className="qp-btn" data-escape="" onClick={() => answer(false)}>
						{t("common.cancel")}
					</button>
				</div>
			</>
		);
	};

	const renderNearby = () => {
		if (nearby.length === 0) {
			return (
				<>
					<p className="qp-note qp-looking">
						{t("ui.bluetoothPanel.lookingForDevicesMakeSureYoursIsInPairingMode")}
					</p>
					<Skeleton rows={3} />
				</>
			);
		}
		return (
			<ul className="qp-list">
				{nearby.map((d) => {
					const isPairing = pairing === d.id;
					return (
						<li key={d.id} className={`qp-row ${isPairing ? "expanded" : ""}`}>
							<button
								className="qp-row-main"
								disabled={pairing !== null}
								onClick={() => void pair(d)}
							>
								<span className="qp-row-icon">
									<KindIcon kind={d.kind} />
								</span>
								<span className="qp-row-text">
									<span className="qp-row-name">{d.name}</span>
									<span className="qp-row-sub">
										{isPairing
											? t("ui.bluetoothPanel.pairing")
											: t("ui.bluetoothPanel.clickToPair")}
									</span>
								</span>
								{isPairing && <LoaderCircle className="qp-row-badge qp-spin" />}
							</button>
							{isPairing && prompt?.id === d.id && (
								<div ref={reveal} className="qp-row-actions">
									{renderPrompt()}
								</div>
							)}
							{error?.id === d.id && <div className="qp-error">{error.text}</div>}
						</li>
					);
				})}
			</ul>
		);
	};

	// What the connection popup draws for an audio device. Its guess comes
	// from the name and class; a neckband or a device named with a model code
	// can't be told apart from headphones, so it can be picked here.
	const renderLooks = (d: BtDevice) => {
		const picked = deviceLookFor(d.name);
		const shown = picked ?? deviceArtFor(d);
		return (
			<div className="qp-chips" role="radiogroup" aria-label={t("ui.bluetoothPanel.looksLike")}>
				<span className="qp-note">{t("ui.bluetoothPanel.looksLike")}</span>
				{DEVICE_LOOKS.map((look) => (
					<button
						key={look.art}
						className={`qp-chip ${shown === look.art ? "on" : ""}`}
						role="radio"
						aria-checked={shown === look.art}
						onClick={() => {
							// Picking what Bloom would guess anyway clears the pick,
							// so a later, better guess still applies.
							setDeviceLook(d.name, look.art === deviceArtFor(d) ? null : look.art);
							setLooksVersion((v) => v + 1);
						}}
					>
						{look.label}
					</button>
				))}
			</div>
		);
	};

	const renderDevices = () => {
		if (devices === null) return <Skeleton rows={3} />;
		if (devices.length === 0) {
			return (
				<div className="qp-empty">
					<span>{t("ui.bluetoothPanel.noPairedDevices")}</span>
					<button className="qp-btn" onClick={() => setAdding(true)}>
						{t("ui.bluetoothPanel.addDevice")}
					</button>
				</div>
			);
		}
		return (
			<ul className="qp-list">
				{devices.map((d) => {
					const expanded = selected === d.id;
					const isBusy = busy === d.id;
					return (
						<li
							key={d.id}
							className={`qp-row ${expanded ? "expanded" : ""} ${d.connected ? "active" : ""}`}
						>
							<button
								className="qp-row-main"
								onClick={() => toggleRow(d.id)}
								aria-expanded={expanded}
							>
								<span className="qp-row-icon">
									<KindIcon kind={d.kind} form={d.form} />
								</span>
								<span className="qp-row-text">
									<span className="qp-row-name">{d.name}</span>
									<span className="qp-row-sub">{statusText(d)}</span>
								</span>
								{d.connected && d.battery !== null && (
									<span className={`bh-meter${d.battery <= LOW_BATTERY ? " low" : ""}`}>
										<span className="bh-meter-value">{d.battery}%</span>
										<span className="bh-meter-bar">
											<span style={{ width: `${Math.max(4, d.battery)}%` }} />
										</span>
									</span>
								)}
							</button>
							{expanded && (
								<div ref={reveal} className="qp-row-actions">
									{d.kind === "audio" && renderLooks(d)}
									{!d.can_connect && (
										<span className="qp-note">
											{t("ui.bluetoothPanel.connectsOnItsOwnWhenItSTurnedOnAnd")}
										</span>
									)}
									<div className="qp-btn-row">
										{d.can_connect && (
											<button
												className={`qp-btn ${d.connected ? "" : "primary"}`}
												disabled={isBusy}
												onClick={() => void setConnected(d, !d.connected)}
											>
												{isBusy ? (
													<LoaderCircle className="qp-spin" />
												) : d.connected ? (
													t("ui.bluetoothPanel.disconnect")
												) : (
													t("ui.bluetoothPanel.connect")
												)}
											</button>
										)}
										<ConfirmButton
											label={t("common.remove")}
											confirm={t("ui.bluetoothPanel.removeConfirm")}
											warning={t("ui.bluetoothPanel.removeWarning")}
											disabled={isBusy}
											onConfirm={() => void remove(d)}
										/>
									</div>
								</div>
							)}
							{error?.id === d.id && <div className="qp-error">{error.text}</div>}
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
					onClick={adding ? () => setAdding(false) : onBack}
					aria-label={
						adding ? t("ui.bluetoothPanel.backToDevices") : t("ui.bluetoothPanel.backToControls")
					}
				>
					<ChevronLeft />
				</button>
				<span className="qp-title">
					{adding ? t("ui.bluetoothPanel.addADevice") : t("notch.commandCenter.bluetooth")}
				</span>
				{!adding && (
					<button
						className="qp-icon-btn"
						onClick={() => setAdding(true)}
						disabled={!enabled}
						aria-label={t("ui.bluetoothPanel.addADevice")}
						title={t("ui.bluetoothPanel.addADevice")}
					>
						<Plus />
					</button>
				)}
				<button
					className={`qp-switch ${enabled ? "on" : ""}`}
					role="switch"
					aria-checked={enabled}
					aria-label={t("notch.commandCenter.bluetooth")}
					onClick={onToggle}
				>
					<span />
				</button>
			</div>
			<div className="qp-body">
				{!enabled ? (
					<div className="qp-empty">
						<BluetoothOff />
						{t("ui.bluetoothPanel.bluetoothIsOff")}
						<button type="button" className="qp-btn" onClick={onToggle}>
							{t("ui.bluetoothPanel.turnOn")}
						</button>
					</div>
				) : adding ? (
					renderNearby()
				) : (
					renderDevices()
				)}
			</div>
			<button className="qp-footer" onClick={() => invoke("open_bluetooth_settings")}>
				{t("ui.bluetoothPanel.moreBluetoothSettings")}
			</button>
		</div>
	);
}
