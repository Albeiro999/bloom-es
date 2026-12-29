import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Speaker } from "lucide-react";
import { t } from "../i18n";
import { Switch } from "./controls";
import { SettingRow } from "./SettingRow";
import { OwnRow, useStoredNames } from "./storeControls";

interface AudioOutput {
	id: string;
	name: string;
	is_default: boolean;
}

/** Which sound outputs there are to choose from. One that is hidden can be unplugged now. */
export function HiddenOutputs() {
	const [hidden, save] = useStoredNames("bloom-audio-hidden-outputs");
	const [outputs, setOutputs] = useState<AudioOutput[]>([]);
	useEffect(() => {
		invoke<AudioOutput[] | null>("get_audio_outputs").then(
			(found) => setOutputs(found ?? []),
			() => {}
		);
	}, []);
	return (
		<OwnRow
			previewId="hidden-outputs"
			icon={Speaker}
			more={
				<>
					{outputs.length === 0 && <p className="setting-note">{t("settings5b.outputs.none")}</p>}
					{outputs.map(({ id, name, is_default }) => (
						<SettingRow
							key={id}
							label={name}
							desc={is_default ? t("settings5b.outputs.default") : undefined}
						>
							<Switch
								checked={!hidden.includes(id)}
								// The one that sounds is always there.
								disabled={is_default && !hidden.includes(id)}
								onChange={() =>
									void save(
										hidden.includes(id) ? hidden.filter((other) => other !== id) : [...hidden, id]
									)
								}
							/>
						</SettingRow>
					))}
				</>
			}
		>
			{hidden.length > 0 && (
				<button type="button" className="settings-button" onClick={() => void save([])}>
					{t("settings5b.outputs.restore")}
				</button>
			)}
		</OwnRow>
	);
}
