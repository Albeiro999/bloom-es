import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { AnimatePresence, m } from "framer-motion";
import {
	AtSign,
	Check,
	ClipboardList,
	Code,
	Copy,
	Link2,
	QrCode,
	Search,
	Text,
	Trash2,
	X
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
	clipKind,
	removeEntry,
	restoreEntries,
	searchEntries,
	type ClipEntry
} from "../clipboardHistory";
import { useFlip } from "../hooks/useFlip";
import { getLocale, t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { QR_MAX_CHARS } from "../qr";
import { UndoBar } from "./UndoBar";
import "./QuickPanel.css";

const UNDO_MS = 5000;
/** A short history is found faster by eye. */
const SEARCH_FROM = 7;
const ICONS = { link: Link2, email: AtSign, code: Code, text: Text };

/** "ahora", "3 min", "2 h", "5 d". */
function agoText(at: number, now: number): string {
	const minutes = Math.floor((now - at) / 60_000);
	if (minutes < 1) {
		return new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" }).format(0, "second");
	}
	const [value, unit] =
		minutes < 60
			? [minutes, "minute"]
			: minutes < 1440
				? [Math.floor(minutes / 60), "hour"]
				: [Math.floor(minutes / 1440), "day"];
	return new Intl.NumberFormat(getLocale(), { style: "unit", unit, unitDisplay: "short" }).format(
		value
	);
}

/** The text of a row: a link starts at its site, code keeps its lines. */
function ClipText({ text }: { text: string }) {
	const kind = clipKind(text);
	if (kind === "link") {
		const [, site, path] = /^(?:https?:\/\/)?(?:www\.)?([^/?#]+)(.*)$/i.exec(text.trim()) ?? [];
		return (
			<span className="qp-clip-text is-line">
				{site}
				<small>{path.replace(/^\/$/, "")}</small>
			</span>
		);
	}
	if (kind === "code") return <code className="qp-clip-text">{text.trim()}</code>;
	return <span className="qp-clip-text">{text.trim().replace(/\s+/g, " ")}</span>;
}

interface ClipboardPanelProps {
	/** Copied texts, newest first. */
	items: ClipEntry[];
	onChange: (items: ClipEntry[]) => void;
	onPaste: (text: string) => void;
	onShowQr: (text: string) => void;
	/** Keeps the notch open while something is typed in the search. */
	onPinChange: (pinned: boolean) => void;
}

export function ClipboardPanel({
	items,
	onChange,
	onPaste,
	onShowQr,
	onPinChange
}: ClipboardPanelProps) {
	useTranslation();
	// Null while the search is closed.
	const [query, setQuery] = useState<string | null>(null);
	const [copied, setCopied] = useState<string | null>(null);
	// The history before the first of the deletions that can still be undone.
	const [before, setBefore] = useState<ClipEntry[] | null>(null);
	const searchRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLUListElement>(null);

	useEffect(() => () => onPinChange(false), [onPinChange]);
	useEffect(() => {
		if (!before) return;
		const timer = window.setTimeout(() => setBefore(null), UNDO_MS);
		return () => window.clearTimeout(timer);
	}, [before, items]);
	useEffect(() => {
		if (copied === null) return;
		const timer = window.setTimeout(() => setCopied(null), 1200);
		return () => window.clearTimeout(timer);
	}, [copied]);

	const change = (next: ClipEntry[]) => {
		setBefore(before ?? items);
		onChange(next);
	};
	const paste = (text: string) => {
		// Typing in the search holds the notch open: let go, so it can close.
		onPinChange(false);
		onPaste(text);
	};
	const copy = (text: string) => {
		writeText(text)
			.then(() => setCopied(text))
			.catch((error) => console.error("Copying again failed:", error));
	};
	const openSearch = () => {
		setQuery("");
		// The notch window is WS_EX_NOACTIVATE: DOM focus alone cannot receive
		// typing, so the window is focused first (as the timer's edit field does).
		void getCurrentWebviewWindow()
			.setFocus()
			.catch(console.error)
			.finally(() => searchRef.current?.focus());
	};

	const now = Date.now();
	const shown = searchEntries(items, query ?? "");
	useFlip(listRef, "li", [shown.map(({ text }) => text).join("\n")]);
	const removed = before ? before.filter((item) => !items.includes(item)).length : 0;

	/** Up and down go through the rows (and the search above them), Delete deletes. */
	const onRowKey = (event: KeyboardEvent<HTMLElement>, text: string) => {
		const row = event.currentTarget;
		const main = (el?: Element | null) => el?.querySelector<HTMLElement>(".qp-row-main");
		const above = main(row.previousElementSibling);
		const below = main(row.nextElementSibling);
		if (event.key === "ArrowUp") (above ?? searchRef.current)?.focus();
		else if (event.key === "ArrowDown") below?.focus();
		else if (event.key === "Delete") {
			(below ?? above ?? searchRef.current)?.focus();
			change(removeEntry(items, text));
		} else return;
		event.preventDefault();
		event.stopPropagation();
	};

	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				{query === null ? (
					<>
						<span className="qp-title">{t("notch.clipboard.title")}</span>
						{items.length >= SEARCH_FROM && (
							<button
								type="button"
								className="qp-icon-btn"
								aria-label={t("notch.clipboard.search")}
								title={t("notch.clipboard.search")}
								onClick={openSearch}
							>
								<Search />
							</button>
						)}
						{items.length > 0 && (
							<button
								type="button"
								className="qp-icon-btn"
								aria-label={t("notch.clipboard.clear")}
								title={t("notch.clipboard.clear")}
								onClick={() => change([])}
							>
								<Trash2 />
							</button>
						)}
					</>
				) : (
					<div className="qp-search">
						<Search aria-hidden="true" />
						<input
							ref={searchRef}
							value={query}
							placeholder={t("notch.clipboard.search")}
							aria-label={t("notch.clipboard.search")}
							spellCheck={false}
							onMouseDown={() => void getCurrentWebviewWindow().setFocus().catch(console.error)}
							onFocus={() => onPinChange(true)}
							onBlur={() => onPinChange(false)}
							onChange={(e) => setQuery(e.currentTarget.value)}
							onKeyDown={(e) => {
								e.stopPropagation();
								if (isImeComposing(e)) return;
								if (e.key === "Enter" && shown.length) paste(shown[0].text);
								else if (e.key === "Escape") {
									// React doesn't report the blur of a field that goes away.
									if (!query) e.currentTarget.blur();
									setQuery(query ? "" : null);
								} else if (e.key === "ArrowDown") {
									e.preventDefault();
									listRef.current?.querySelector<HTMLElement>(".qp-row-main")?.focus();
								}
							}}
						/>
						<button
							type="button"
							className="qp-icon-btn"
							aria-label={t("notch.clipboard.closeSearch")}
							onClick={() => setQuery(null)}
						>
							<X />
						</button>
					</div>
				)}
			</div>
			<div className="qp-body">
				{shown.length > 0 ? (
					<ul ref={listRef} className="qp-list" onWheel={(e) => e.stopPropagation()}>
						<AnimatePresence initial={false} mode="popLayout">
							{shown.map(({ text, at }) => {
								const kind = clipKind(text);
								const Icon = kind === "color" ? null : ICONS[kind];
								return (
									<m.li
										key={text}
										initial={{ opacity: 0, y: -6 }}
										animate={{ opacity: 1, y: 0 }}
										exit={{ opacity: 0, transition: { duration: 0.11 } }}
										transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
										className={`qp-row qp-clip${copied === text ? " is-copied" : ""}`}
										onKeyDown={(e) => onRowKey(e, text)}
									>
										<button
											type="button"
											className="qp-row-main"
											title={text}
											onClick={() => paste(text)}
										>
											{Icon ? (
												<span className="qp-row-icon">
													<Icon />
												</span>
											) : (
												<span className="qp-row-icon qp-clip-color">
													<span style={{ background: text.trim() }} />
												</span>
											)}
											<ClipText text={text} />
											{at > 0 && <time className="qp-clip-ago">{agoText(at, now)}</time>}
										</button>
										<span className="qp-clip-do">
											<button
												type="button"
												className="qp-icon-btn"
												aria-label={t(
													copied === text ? "notch.clipboard.copied" : "notch.clipboard.copy"
												)}
												title={t("notch.clipboard.copy")}
												onClick={() => copy(text)}
											>
												{copied === text ? <Check strokeWidth={2.6} /> : <Copy />}
											</button>
											{text.length <= QR_MAX_CHARS && (
												<button
													type="button"
													className="qp-icon-btn"
													aria-label={t("wire3c.search.showQr")}
													title={t("wire3c.search.showQr")}
													onClick={() => onShowQr(text)}
												>
													<QrCode />
												</button>
											)}
											<button
												type="button"
												className="qp-icon-btn"
												aria-label={t("notch.clipboard.remove")}
												title={t("notch.clipboard.remove")}
												onClick={() => change(removeEntry(items, text))}
											>
												<X />
											</button>
										</span>
									</m.li>
								);
							})}
						</AnimatePresence>
					</ul>
				) : query?.trim() ? (
					<div className="qp-empty">
						{t("notch.clipboard.nothingFound", { query: query.trim() })}
					</div>
				) : (
					<div className="qp-empty">
						<ClipboardList />
						<span>{t("notch.clipboard.empty")}</span>
					</div>
				)}
			</div>
			<UndoBar
				count={removed}
				onUndo={() => {
					onChange(restoreEntries(items, before!));
					setBefore(null);
				}}
			/>
		</div>
	);
}
