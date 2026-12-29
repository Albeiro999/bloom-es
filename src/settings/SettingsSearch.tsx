import { Search, X } from "lucide-react";
import {
	memo,
	useEffect,
	useId,
	useRef,
	useState,
	type KeyboardEvent,
	type ReactNode
} from "react";
import { useSettingsRead } from "../hooks/useSettingStore";
import { t, useTranslation } from "../i18n";
import { isImeComposing } from "../ime";
import type { Range } from "../search/rank";
import { Switch } from "./controls";
import { PANEL_KEYS, ROW_SETTINGS } from "./rowSettings";
import { findSettings, type SettingsHit } from "./settingsIndex";
import type { RowSwitch } from "./useSettings";
import "./SettingsSearch.css";

export interface SettingsSearchProps {
	onGoTo: (tab: string, previewId?: string) => void;
	/** The switch of the row `tab:previewId`, when it is only on or off. */
	switchOf: (id: string) => RowSwitch | null;
	/** The only switch Windows keeps, and not a setting: with it the search is drawn again. */
	autostart: boolean;
}

/** How many results show before asking for all of them. */
const FIRST = 8;

/** The name with the letters that match lit up, as in the Buscador. */
function Name({ text, lit }: { text: string; lit: Range[] }) {
	const parts: ReactNode[] = [];
	let at = 0;
	for (const [start, end] of lit) {
		parts.push(text.slice(at, start), <mark key={start}>{text.slice(start, end)}</mark>);
		at = end;
	}
	return (
		<span className="settings-search-name">
			{parts}
			{text.slice(at)}
		</span>
	);
}

/** The switch of a hit. Of a panel it depends on the rest: the Island always keeps one. */
function HitSwitch({ id, switchOf }: { id: string } & Pick<SettingsSearchProps, "switchOf">) {
	const on = useSettingsRead(
		[...(ROW_SETTINGS[id] ?? []), ...PANEL_KEYS, "bloom-notch-glow"],
		() => switchOf(id)?.on ?? null
	);
	if (on === null) return null;
	return (
		<span
			className="settings-search-switch"
			title={t("settings.plus.find.toggle")}
			onClick={(e) => e.stopPropagation()}
		>
			<span aria-hidden="true">
				<Switch checked={on} onChange={() => void switchOf(id)?.toggle()} />
			</span>
			<span className="visually-hidden">
				{t(on ? "settings.plus.find.on" : "settings.plus.find.off")}
			</span>
		</span>
	);
}

/** Search box over every setting (Ctrl+F). */
export const SettingsSearch = memo(function SettingsSearch({
	onGoTo,
	switchOf
}: SettingsSearchProps) {
	useTranslation();
	const id = useId();
	const input = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const [query, setQuery] = useState("");
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(0);
	const [all, setAll] = useState(false);

	useEffect(() => {
		const onKeyDown = (e: globalThis.KeyboardEvent) => {
			if (!e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== "f") return;
			// Before the browser opens its own search.
			e.preventDefault();
			input.current?.select();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const searching = open && query.trim() !== "";
	const groups = searching ? findSettings(query, t, all ? Infinity : FIRST) : null;
	const hits = groups?.flatMap((group) => group.hits) ?? [];
	const total =
		hits.length < FIRST || all
			? hits.length
			: findSettings(query, t, Infinity).reduce((sum, group) => sum + group.hits.length, 0);

	useEffect(() => {
		list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
	}, [active, query]);

	const search = (text: string) => {
		setQuery(text);
		setActive(0);
		setAll(false);
		setOpen(true);
	};
	const choose = ({ entry }: SettingsHit) => {
		search("");
		// The row takes the keyboard; a tab leaves it nowhere, so its button does.
		if (!entry.previewId) document.getElementById(`tab-${entry.tab}`)?.focus();
		onGoTo(entry.tab, entry.previewId);
	};
	const onKeyDown = (e: KeyboardEvent) => {
		if (isImeComposing(e)) return;
		if (e.key === "Escape") {
			if (query) search("");
			else input.current?.blur();
		} else if (e.key === "Enter") {
			const hit = hits[active];
			const toggle = e.ctrlKey && hit && switchOf(`${hit.entry.tab}:${hit.entry.previewId}`);
			if (toggle) toggle.toggle();
			else if (hit) choose(hit);
		} else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			const step = e.key === "ArrowDown" ? 1 : -1;
			if (step === 1 && active === hits.length - 1 && total > hits.length) {
				// Past the last one come the rest.
				setAll(true);
				setActive(active + 1);
			} else if (hits.length) setActive((active + step + hits.length) % hits.length);
			else setOpen(true);
		} else return;
		e.preventDefault();
	};

	return (
		<div
			className="settings-search"
			role="search"
			onBlur={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
			}}
		>
			<Search size={14} strokeWidth={2} aria-hidden="true" />
			<input
				ref={input}
				type="text"
				role="combobox"
				aria-label={t("settings.plus.find.label")}
				aria-autocomplete="list"
				aria-expanded={hits.length > 0}
				aria-controls={`${id}-list`}
				aria-activedescendant={hits.length ? `${id}-${active}` : undefined}
				autoComplete="off"
				spellCheck={false}
				placeholder={t("settings.plus.find.placeholder")}
				value={query}
				onChange={(e) => search(e.target.value)}
				onFocus={() => setOpen(true)}
				onKeyDown={onKeyDown}
			/>
			{query ? (
				<button
					type="button"
					aria-label={t("notch.search.clear")}
					title={t("notch.search.clear")}
					// The keyboard stays in the field.
					onMouseDown={(e) => e.preventDefault()}
					onClick={() => search("")}
				>
					<X size={12} strokeWidth={2.25} aria-hidden="true" />
				</button>
			) : (
				<kbd aria-hidden="true">{t("settings.plus.find.shortcut")}</kbd>
			)}
			{groups && (
				<div className="settings-search-found">
					{groups.length === 0 && (
						<p role="status">
							{t("settings.plus.find.none", { query: query.trim() })}
							<small>{t("settings.plus.find.noneHint")}</small>
						</p>
					)}
					<div
						ref={list}
						id={`${id}-list`}
						role="listbox"
						aria-label={t("notch.search.results")}
						onMouseDown={(e) => e.preventDefault()}
					>
						{groups.map((group) => (
							<div key={group.tab} role="group" aria-label={t(`settings.tabs.${group.tab}`)}>
								<h2 aria-hidden="true">{t(`settings.tabs.${group.tab}`)}</h2>
								{group.hits.map((hit) => {
									const at = hits.indexOf(hit);
									return (
										<div
											key={hit.entry.previewId ?? ""}
											id={`${id}-${at}`}
											role="option"
											aria-selected={at === active}
											onPointerMove={() => setActive(at)}
											onClick={() => choose(hit)}
										>
											<span className="settings-search-text">
												<Name text={hit.label} lit={hit.lit} />
												{hit.desc && <small>{hit.desc}</small>}
											</span>
											<HitSwitch
												id={`${hit.entry.tab}:${hit.entry.previewId}`}
												switchOf={switchOf}
											/>
										</div>
									);
								})}
							</div>
						))}
					</div>
					{total > hits.length && (
						<button
							type="button"
							className="settings-search-all"
							// The keyboard stays in the field.
							onMouseDown={(e) => e.preventDefault()}
							onClick={() => setAll(true)}
						>
							{t("settings.plus.find.all", { total })}
						</button>
					)}
				</div>
			)}
		</div>
	);
});
