import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import { t, tCount } from "../i18n";
import { siteOf } from "./lists";
import { OwnRow, useJob } from "./storeControls";

/**
 * The calendars of the user, by their private .ics address. Whoever has one can read the
 * calendar: they are not a setting (calendar_ics.rs keeps them), and here only their site shows.
 */
export function CalendarSources() {
	const [addresses, setAddresses] = useState<string[]>([]);
	const [address, setAddress] = useState("");
	const { busy, run, note } = useJob();
	useEffect(() => {
		invoke<string[] | null>("get_ics_calendar_urls").then(
			(saved) => setAddresses(saved ?? []),
			() => {}
		);
	}, []);

	const read = () =>
		run("settings5b.ics.unread", async () => {
			const events = await invoke<number | null>("refresh_calendar_ics");
			return tCount("settings5b.ics.read", events ?? 0);
		});
	const save = (next: string[]) =>
		run("settings5b.ics.failed", async () => {
			await invoke("set_ics_calendar_urls", { urls: next });
			setAddresses((await invoke<string[] | null>("get_ics_calendar_urls")) ?? next);
			setAddress("");
			if (next.length > addresses.length) await read();
		});
	const add = (e: FormEvent) => {
		e.preventDefault();
		void save([...addresses, address.trim()]);
	};

	return (
		<>
			<OwnRow previewId="ics-calendars">
				{addresses.length > 0 && (
					<button
						type="button"
						className="settings-button"
						disabled={busy}
						onClick={() => void read()}
					>
						{t(busy ? "settings5b.ics.reading" : "settings5b.ics.refresh")}
					</button>
				)}
			</OwnRow>
			{addresses.map((one, i) => {
				const name = t("settings5b.ics.name", { number: i + 1, host: siteOf(one) });
				return (
					<div key={one} className="setting-block">
						<div className="extra-folder-row">
							<span className="extra-folder-name">{name}</span>
							<button
								type="button"
								className="extra-folder-remove"
								disabled={busy}
								aria-label={t("settings5b.ics.remove", { name })}
								title={t("settings5b.ics.remove", { name })}
								onClick={() => void save(addresses.filter((other) => other !== one))}
							>
								<X size={14} strokeWidth={2} aria-hidden="true" />
							</button>
						</div>
					</div>
				);
			})}
			<form className="setting-block" onSubmit={add}>
				<input
					type="text"
					inputMode="url"
					className="settings-input"
					autoComplete="off"
					spellCheck={false}
					placeholder={t("settings5b.ics.address")}
					aria-label={t("settings5b.ics.address")}
					value={address}
					onChange={(e) => setAddress(e.target.value)}
				/>
				<button type="submit" className="settings-button" disabled={busy || !address.trim()}>
					{t("settings5b.ics.add")}
				</button>
			</form>
			{note}
			<p className="setting-note">{t("settings5b.ics.private")}</p>
		</>
	);
}
