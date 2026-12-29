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
	Pin,
	PinOff,
	QrCode,
	Search,
	Text,
	Trash2,
	X
} from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { clipKind } from "../clipboardHistory";
import { useFlip } from "../hooks/useFlip";
import { getLocale, t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import { QR_MAX_CHARS } from "../qr";
import {
	clipId,
	removeClip,
	restoreClips,
	shownClips,
	textsOf,
	togglePin,
	type ClipFilter,
	type RichClip
} from "./ClipboardPanel.history";
import { UndoBar } from "./UndoBar";
import "./QuickPanel.css";
import "./ClipboardPanel.css";

const UNDO_MS = 5000;
/** A short history is found faster by eye. */
const SEARCH_FROM = 7;
const FILTERS: ClipFilter[] = ["all", "texts", "images"];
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
	return new Intl.NumberFormat(getLocale(), {
		style: "unit",
		unit,
		unitDisplay: "short"
	}).format(value);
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
	items: RichClip[]; // newest first
	onChange: (items: RichClip[]) => void;
	onPaste: (text: string) => void;
	onCopyImage: (path: string) => Promise<unknown>;
	onShowQr: (text: string) => void;
	/** Keeps the notch open while something is typed in the search. */
	onPinChange: (pinned: boolean) => void;
}

export function ClipboardPanel({
	items,
	onChange,
	onPaste,
	onCopyImage,
	onShowQr,
	onPinChange
}: ClipboardPanelProps) {
	useTranslation();
	// Null while the search is closed.
	const [query, setQuery] = useState<string | null>(null);
	// Ids of the clip just copied and of the image that could not be.
	const [copied, setCopied] = useState<string | null>(null);
	const [failed, setFailed] = useState<string | null>(null);
	const [filter, setFilter] = useState<ClipFilter>("all");
	// The history before the first of the deletions that can still be undone.
	const [before, setBefore] = useState<RichClip[] | null>(null);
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
	useEffect(() => {
		if (failed === null) return;
		const timer = window.setTimeout(() => setFailed(null), 3000);
		return () => window.clearTimeout(timer);
	}, [failed]);

	const change = (next: RichClip[]) => {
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
			.then(() => setCopied(`t:${text}`))
			.catch((error) => console.error("Copying again failed:", error));
	};
	const copyImage = (path: string) => {
		setFailed(null);
		onCopyImage(path)
			.then(() => setCopied(`i:${path}`))
			.catch((error) => {
				console.error("Copying the image failed:", error);
				setFailed(`i:${path}`);
			});
	};
	const activate = ({ text, image }: RichClip) => {
		if (image) copyImage(image.path);
		else paste(text!);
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
	const texts = textsOf(items).length;
	// It stays while one kind is chosen, even if its last clip goes: there is a way back.
	const filtering = filter !== "all" || (texts > 0 && texts < items.length);
	const shown = shownClips(items, query ?? "", query?.trim() ? "all" : filter);
	useFlip(listRef, "li", [shown.map(clipId).join("\n")]);
	const kept = new Set(items.map(clipId));
	// The files of deleted images are gone: only texts come back.
	const removed = before ? textsOf(before).filter(({ text }) => !kept.has(`t:${text}`)).length : 0;

	const onFilterKey = (event: KeyboardEvent<HTMLElement>) => {
		const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
		if (!step) return;
		event.preventDefault();
		event.stopPropagation();
		const next = (FILTERS.indexOf(filter) + step + FILTERS.length) % FILTERS.length;
		setFilter(FILTERS[next]);
		event.currentTarget.querySelectorAll("button")[next].focus();
	};

	/** Up and down go through the rows (and the search above them), Delete deletes. */
	const onRowKey = (event: KeyboardEvent<HTMLElement>, id: string) => {
		const row = event.currentTarget;
		const main = (el?: Element | null) => el?.querySelector<HTMLElement>(".qp-row-main");
		const above = main(row.previousElementSibling);
		const below = main(row.nextElementSibling);
		if (event.key === "ArrowUp") (above ?? searchRef.current)?.focus();
		else if (event.key === "ArrowDown") below?.focus();
		else if (event.key === "Delete") {
			(below ?? above ?? searchRef.current)?.focus();
			change(removeClip(items, id));
		} else return;
		event.preventDefault();
		event.stopPropagation();
	};

	return (
		<div className="qp" onClick={(e) => e.stopPropagation()}>
			<div className="qp-header">
				{query === null ? (
					<>
						{filtering ? (
							<div
								className="qp-chips cbp-filter"
								role="radiogroup"
								aria-label={t("island5c.clipboard.filter")}
								onKeyDown={onFilterKey}
							>
								{FILTERS.map((kind) => (
									<button
										key={kind}
										type="button"
										role="radio"
										aria-checked={filter === kind}
										tabIndex={filter === kind ? 0 : -1}
										className={`qp-chip${filter === kind ? " on" : ""}`}
										onClick={() => setFilter(kind)}
									>
										{t(`island5c.clipboard.${kind}`)}
									</button>
								))}
							</div>
						) : (
							<span className="qp-title">{t("notch.clipboard.title")}</span>
						)}
						{texts >= SEARCH_FROM && (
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
								if (e.key === "Enter" && shown.length) activate(shown[0]);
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
							{shown.map((clip) => {
								const { text, image, at, pinned } = clip;
								const id = clipId(clip);
								const kind = image ? null : clipKind(text!);
								const Icon = kind && kind !== "color" ? ICONS[kind] : null;
								const pinLabel = t(`island5c.clipboard.${pinned ? "unpin" : "pin"}`);
								const when = pinned ? (
									<span className="qp-clip-ago cbp-mark" aria-hidden="true">
										<Pin />
									</span>
								) : (
									at > 0 && <time className="qp-clip-ago">{agoText(at, now)}</time>
								);
								return (
									<m.li
										key={id}
										initial={{ opacity: 0, y: -6 }}
										animate={{ opacity: 1, y: 0 }}
										exit={{ opacity: 0, transition: { duration: 0.11 } }}
										transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
										className={`qp-row qp-clip${image ? "" : " cbp-text"}${copied === id ? " is-copied" : ""}`}
										onKeyDown={(e) => onRowKey(e, id)}
									>
										<button
											type="button"
											className="qp-row-main"
											title={text ?? t("island5c.clipboard.copyImage")}
											onClick={() => activate(clip)}
										>
											{image ? (
												<>
													<img className="cbp-thumb" src={image.thumbnail} alt="" />
													<span className="qp-clip-text">
														{t("island5c.clipboard.image", {
															width: image.width,
															height: image.height
														})}
													</span>
												</>
											) : (
												<>
													{Icon ? (
														<span className="qp-row-icon">
															<Icon />
														</span>
													) : (
														<span className="qp-row-icon qp-clip-color">
															<span style={{ background: text!.trim() }} />
														</span>
													)}
													<ClipText text={text!} />
												</>
											)}
											{when}
										</button>
										<span className="qp-clip-do">
											{image ? (
												copied === id && (
													<span
														className="cbp-copied"
														role="status"
														aria-label={t("notch.clipboard.copied")}
													>
														<Check strokeWidth={2.6} />
													</span>
												)
											) : (
												<button
													type="button"
													className="qp-icon-btn"
													aria-label={t(
														copied === id ? "notch.clipboard.copied" : "notch.clipboard.copy"
													)}
													title={t("notch.clipboard.copy")}
													onClick={() => copy(text!)}
												>
													{copied === id ? <Check strokeWidth={2.6} /> : <Copy />}
												</button>
											)}
											<button
												type="button"
												className="qp-icon-btn"
												aria-label={pinLabel}
												aria-pressed={pinned}
												title={pinLabel}
												onClick={() => onChange(togglePin(items, id))}
											>
												{pinned ? <PinOff /> : <Pin />}
											</button>
											{text !== undefined && text.length <= QR_MAX_CHARS && (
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
												onClick={() => change(removeClip(items, id))}
											>
												<X />
											</button>
										</span>
										{failed === id && (
											<div className="qp-error" role="alert">
												{t("island5c.clipboard.copyFailed")}
											</div>
										)}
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
						<span>
							{t(
								items.length === 0 || filter === "all"
									? "island5c.clipboard.empty"
									: filter === "texts"
										? "island5c.clipboard.noTexts"
										: "island5c.clipboard.noImages"
							)}
						</span>
					</div>
				)}
			</div>
			<UndoBar
				count={removed}
				onUndo={() => {
					onChange(
						restoreClips(
							items,
							before!.filter((clip) => !clip.image || kept.has(clipId(clip)))
						)
					);
					setBefore(null);
				}}
			/>
		</div>
	);
}
