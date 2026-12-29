import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderInput } from "lucide-react";
import { t, tCount } from "../i18n";
import { Switch } from "./controls";
import { appOfKey } from "./lists";
import { SettingRow } from "./SettingRow";
import { OwnRow, useJob } from "./storeControls";

/** As icon_packs.rs answers. */
interface IconPackMatch {
	file_path: string;
	file_name: string;
	/** The key of the icon it would replace. */
	matched_app: string | null;
	already_custom: boolean;
}

/** A folder of images for many apps at once: what matches is seen before anything changes. */
export function IconPack() {
	const [found, setFound] = useState<IconPackMatch[]>([]);
	const [overwrite, setOverwrite] = useState(false);
	const { busy, run, note } = useJob();
	const matched = found.filter(({ matched_app }) => matched_app);
	const others = found.length - matched.length;
	const usable = matched.filter(({ already_custom }) => overwrite || !already_custom);

	const choose = () =>
		run("settings5b.pack.failed", async () => {
			const { open } = await import("@tauri-apps/plugin-dialog");
			const folder = await open({ directory: true, title: t("settings5b.pack.dialog") });
			if (typeof folder !== "string") return;
			const seen = (await invoke<IconPackMatch[] | null>("preview_icon_pack", { folder })) ?? [];
			setFound(seen.sort((a, b) => Number(!a.matched_app) - Number(!b.matched_app)));
			setOverwrite(false);
			if (!seen.length) return t("settings5b.pack.empty");
		});
	const apply = () =>
		run("settings5b.pack.failed", async () => {
			const entries = usable.map(({ matched_app, file_path }) => ({
				app_key: matched_app,
				file_path
			}));
			const changed = await invoke<number | null>("apply_icon_pack", {
				entries,
				overwriteExisting: overwrite
			});
			setFound([]);
			return tCount("settings5b.pack.applied", changed ?? 0);
		});
	const restore = () =>
		run("settings5b.pack.failed", async () => {
			const back = await invoke<number | null>("restore_icon_pack_backup");
			return back ? tCount("settings5b.pack.restored", back) : t("settings5b.pack.nothing");
		});

	return (
		<OwnRow
			previewId="icon-pack"
			icon={FolderInput}
			more={
				<>
					<div className="setting-block">
						<button
							type="button"
							className="settings-button"
							disabled={busy}
							onClick={() => void choose()}
						>
							{t(busy ? "settings5b.pack.looking" : "settings5b.pack.choose")}
						</button>
						<button
							type="button"
							className="settings-button"
							disabled={busy}
							onClick={() => void restore()}
						>
							{t("settings5b.pack.restore")}
						</button>
					</div>
					{note}
					{found.length > 0 && (
						<>
							<p className="setting-note" role="status">
								{tCount("settings5b.pack.found", matched.length)}
								{others > 0 && `. ${tCount("settings5b.pack.unmatched", others)}`}
							</p>
							<div className="setting-block">
								<div className="icon-pack-found">
									<table>
										<thead>
											<tr>
												<th scope="col">{t("settings5b.pack.file")}</th>
												<th scope="col">{t("settings5b.pack.app")}</th>
											</tr>
										</thead>
										<tbody>
											{found.map(({ file_path, file_name, matched_app, already_custom }) => (
												<tr key={file_path} className={matched_app ? undefined : "is-unmatched"}>
													<td>{file_name}</td>
													<td>
														{matched_app ? appOfKey(matched_app) : t("settings5b.pack.nobody")}
														{already_custom && <small>{t("settings5b.pack.own")}</small>}
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							</div>
							{matched.some(({ already_custom }) => already_custom) && (
								<SettingRow label={t("settings5b.pack.overwrite")}>
									<Switch checked={overwrite} onChange={() => setOverwrite(!overwrite)} />
								</SettingRow>
							)}
							<div className="setting-block">
								<button
									type="button"
									className="settings-button"
									aria-pressed={true}
									disabled={busy || !usable.length}
									onClick={() => void apply()}
								>
									{t("settings5b.pack.apply")}
								</button>
								<button type="button" className="settings-button" onClick={() => setFound([])}>
									{t("common.cancel")}
								</button>
							</div>
						</>
					)}
				</>
			}
		/>
	);
}
