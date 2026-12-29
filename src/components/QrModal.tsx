import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Copy, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import {
	QR_MARGIN,
	QR_MAX_CHARS,
	qrMatrix,
	qrSvg,
	wifiQrPayload,
	type QrMatrix,
	type WifiSecurity
} from "../qr";
import "./QuickPanel.css";
import "./QrModal.css";

/** Big enough to print or to send in a chat. */
const PNG_SIZE = 640;

function pngOf(matrix: QrMatrix): Promise<Blob> {
	const size = matrix.length + QR_MARGIN * 2;
	const scale = Math.ceil(PNG_SIZE / size);
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = size * scale;
	const ctx = canvas.getContext("2d")!;
	ctx.fillStyle = "#fff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.fillStyle = "#000";
	matrix.forEach((row, y) =>
		row.forEach((dark, x) => {
			if (dark) ctx.fillRect((x + QR_MARGIN) * scale, (y + QR_MARGIN) * scale, scale, scale);
		})
	);
	return new Promise((resolve, reject) =>
		canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG"))), "image/png")
	);
}

// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive typing.
const focusWindow = () => getCurrentWebviewWindow().setFocus().catch(console.error);

interface QrModalProps {
	/** Text or link it opens with. */
	text?: string;
	/** Opens on the Wi-Fi side, with this network filled in. */
	wifi?: { ssid: string; security?: WifiSecurity };
	onClose: () => void;
	/** Keeps the notch open while something is being written. */
	onPinChange?: (pinned: boolean) => void;
}

export function QrModal({ text: initialText = "", wifi, onClose, onPinChange }: QrModalProps) {
	useTranslation();
	const [kind, setKind] = useState<"text" | "wifi">(wifi ? "wifi" : "text");
	const [text, setText] = useState(initialText);
	const [ssid, setSsid] = useState(wifi?.ssid ?? "");
	const [security, setSecurity] = useState<WifiSecurity>(wifi?.security ?? "WPA");
	const [password, setPassword] = useState("");
	const [result, setResult] = useState<"copied" | "failed" | null>(null);
	const rootRef = useRef<HTMLDivElement>(null);

	// Escape works from the start, and the focus goes back where it was.
	useEffect(() => {
		const before = document.activeElement;
		void focusWindow();
		rootRef.current?.focus();
		return () => {
			if (before instanceof HTMLElement) before.focus();
		};
	}, []);
	useEffect(() => () => onPinChange?.(false), [onPinChange]);

	const needsPassword = security !== "nopass";
	const payload =
		kind === "text"
			? text.trim()
			: ssid && (password || !needsPassword)
				? wifiQrPayload(ssid, password, security)
				: "";
	const matrix = useMemo(() => qrMatrix(payload), [payload]);
	const svg = useMemo(() => matrix && qrSvg(matrix), [matrix]);

	useEffect(() => setResult(null), [payload]);
	useEffect(() => {
		if (!result) return;
		const timer = window.setTimeout(() => setResult(null), 2000);
		return () => window.clearTimeout(timer);
	}, [result]);

	const copy = async (write: () => Promise<void>) => {
		try {
			await write();
			setResult("copied");
		} catch (error) {
			console.error("Could not copy the QR code:", error);
			setResult("failed");
		}
	};
	const copyPng = (code: QrMatrix) =>
		copy(async () => {
			// The browser only lets the focused window write an image.
			await focusWindow();
			await navigator.clipboard.write([new ClipboardItem({ "image/png": pngOf(code) })]);
		});

	const typing = {
		onMouseDown: () => void focusWindow(),
		onFocus: () => onPinChange?.(true),
		onBlur: () => onPinChange?.(false)
	};
	return (
		<div
			ref={rootRef}
			className="qp qr"
			role="dialog"
			aria-label={t("islandWidgets.qr.title")}
			tabIndex={-1}
			onClick={(e) => e.stopPropagation()}
			onKeyDown={(e) => {
				if (e.key !== "Escape" || isImeComposing(e)) return;
				e.preventDefault();
				e.stopPropagation();
				onClose();
			}}
		>
			<div className="qp-header">
				<span className="qp-title">{t("islandWidgets.qr.title")}</span>
				<div className="qr-kinds" role="group" aria-label={t("islandWidgets.qr.kind")}>
					<button type="button" aria-pressed={kind === "text"} onClick={() => setKind("text")}>
						{t("islandWidgets.qr.text")}
					</button>
					<button type="button" aria-pressed={kind === "wifi"} onClick={() => setKind("wifi")}>
						{t("islandWidgets.qr.wifi")}
					</button>
				</div>
				<button
					type="button"
					className="qp-icon-btn"
					data-escape
					aria-label={t("islandWidgets.qr.close")}
					onClick={onClose}
				>
					<X />
				</button>
			</div>
			<div className="qr-body">
				<div className="qr-code">
					{svg ? (
						<img
							src={`data:image/svg+xml,${encodeURIComponent(svg)}`}
							alt={t("islandWidgets.qr.alt")}
							draggable={false}
						/>
					) : (
						<p>{t(payload ? "islandWidgets.qr.tooLong" : "islandWidgets.qr.empty")}</p>
					)}
				</div>
				<div className="qr-side">
					{kind === "text" ? (
						<textarea
							value={text}
							maxLength={QR_MAX_CHARS}
							placeholder={t("islandWidgets.qr.placeholder")}
							aria-label={t("islandWidgets.qr.content")}
							spellCheck={false}
							onChange={(e) => setText(e.target.value)}
							onWheel={(e) => e.stopPropagation()}
							{...typing}
						/>
					) : (
						<>
							<input
								type="text"
								value={ssid}
								maxLength={32}
								placeholder={t("islandWidgets.qr.network")}
								aria-label={t("islandWidgets.qr.network")}
								spellCheck={false}
								onChange={(e) => setSsid(e.target.value)}
								{...typing}
							/>
							<select
								value={security}
								aria-label={t("islandWidgets.qr.security")}
								onChange={(e) => setSecurity(e.target.value as WifiSecurity)}
								{...typing}
							>
								<option value="WPA">WPA / WPA2 / WPA3</option>
								<option value="WEP">WEP</option>
								<option value="nopass">{t("islandWidgets.qr.open")}</option>
							</select>
							{needsPassword && (
								<input
									type="password"
									value={password}
									maxLength={63}
									placeholder={t("islandWidgets.qr.password")}
									aria-label={t("islandWidgets.qr.password")}
									autoComplete="off"
									onChange={(e) => setPassword(e.target.value)}
									{...typing}
								/>
							)}
						</>
					)}
					<div className="qr-actions">
						<button type="button" disabled={!matrix} onClick={() => matrix && void copyPng(matrix)}>
							<Copy size={12} aria-hidden="true" />
							{t("islandWidgets.qr.copyPng")}
						</button>
						<button
							type="button"
							disabled={!svg}
							onClick={() => svg && void copy(() => writeText(svg))}
						>
							<Copy size={12} aria-hidden="true" />
							{t("islandWidgets.qr.copySvg")}
						</button>
					</div>
					<p className="qr-result" role="status">
						{result && t(`islandWidgets.qr.${result}`)}
					</p>
				</div>
			</div>
		</div>
	);
}
