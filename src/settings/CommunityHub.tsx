import { useId, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { setSettingValue, setSettingValues, settingNow } from "../hooks/useSettingStore";
import { t, tCount } from "../i18n";
import { recipeSettings, savedSetting } from "../lookEngine";
import { addProfileRaw, parseProfiles } from "../profiles";
import { SCRIPTS_KEY } from "../search/scripts";
import {
	HUB_ITEMS,
	HUB_KINDS,
	scriptSource,
	type HubItem,
	type HubKind,
	type HubOf
} from "./CommunityHub.catalog";
import { keepLook, LOOKS_KEY, LookSample, parseLooks } from "./LookStudio";
import { SettingRow } from "./SettingRow";
import { useJob, useStored } from "./storeControls";
import "./CommunityHub.css";

const nameOf = ({ id }: HubItem) => t(`platform6b.hub.items.${id}.name`);
const textOf = ({ id }: HubItem) => t(`platform6b.hub.items.${id}.text`);
const creditOf = ({ author, license }: HubItem) => t("platform6b.hub.by", { author, license });

const ofKind = <K extends HubKind>(kind: K) =>
	HUB_ITEMS.filter((item): item is HubOf<K> => item.kind === kind);

function Look({ item }: { item: HubOf<"look"> }) {
	const { busy, run, note } = useJob();
	const name = nameOf(item);
	const wear = () =>
		run("platform6b.hub.failed", async () => {
			const recipe = { ...item.recipe, name };
			const looks = keepLook(parseLooks(savedSetting(LOOKS_KEY)), recipe);
			const done = await setSettingValues({
				...recipeSettings(recipe),
				[LOOKS_KEY]: JSON.stringify(looks)
			});
			if (done) return t("platform6b.hub.lookOn");
		});
	return (
		<li className="hub-look">
			<LookSample recipe={item.recipe} />
			<span className="hub-name">{name}</span>
			<span className="hub-text">{textOf(item)}</span>
			<span className="hub-text">{creditOf(item)}</span>
			<button
				type="button"
				className="settings-button"
				disabled={busy}
				aria-label={`${t("platform6b.hub.use")}: ${name}`}
				onClick={() => void wear()}
			>
				{t("platform6b.hub.use")}
			</button>
			{note}
		</li>
	);
}

const PROFILES_KEY = "bloom-profiles";

function ProfileItem({ item }: { item: HubOf<"profile"> }) {
	const { busy, run, note } = useJob();
	const id = `hub-${item.id}`;
	const added = parseProfiles(useStored(PROFILES_KEY)).some((profile) => profile.id === id);
	const name = nameOf(item);
	const add = () =>
		run("platform6b.hub.failed", async () => {
			const profile = { id, name, settings: item.settings, pinned_apps: null, rules: [] };
			const next = addProfileRaw(settingNow(PROFILES_KEY), profile);
			if (await setSettingValue(PROFILES_KEY, next)) return t("platform6b.hub.profileAdded");
		});
	const changes = tCount("platform6b.hub.changes", Object.keys(item.settings).length);
	return (
		<>
			<SettingRow label={name} desc={`${textOf(item)}. ${changes}. ${creditOf(item)}`}>
				<button
					type="button"
					className="settings-button"
					disabled={busy || added}
					aria-label={`${t(added ? "platform6b.hub.added" : "platform6b.hub.addProfile")}: ${name}`}
					onClick={() => void add()}
				>
					{t(added ? "platform6b.hub.added" : "platform6b.hub.addProfile")}
				</button>
			</SettingRow>
			{note}
		</>
	);
}

/** Its code first, whole, and only then the button that saves it. Nothing here runs it. */
function Script({ item }: { item: HubOf<"script"> }) {
	const { busy, run, note } = useJob();
	const [reading, setReading] = useState(false);
	const code = useId();
	const name = nameOf(item);
	const source = scriptSource(item, name);
	const save = () =>
		run("platform6b.hub.failed", async () => {
			const file = await invoke<string>("install_script_command", {
				filename: item.filename,
				source
			});
			setReading(false);
			const found = settingNow(SCRIPTS_KEY) === "true";
			return t(found ? "platform6b.hub.saved" : "platform6b.hub.savedOff", {
				file: file || item.filename
			});
		});
	return (
		<>
			<SettingRow label={name} desc={`${textOf(item)}. ${creditOf(item)}`}>
				<button
					type="button"
					className="settings-button"
					aria-expanded={reading}
					aria-controls={reading ? code : undefined}
					aria-label={`${t("platform6b.hub.seeCode")}: ${name}`}
					onClick={() => setReading(!reading)}
				>
					{t("platform6b.hub.seeCode")}
				</button>
			</SettingRow>
			{reading && (
				<div id={code} className="hub-code">
					<pre tabIndex={0} aria-label={t("platform6b.hub.codeOf", { name })}>
						{source}
					</pre>
					<p>{t("platform6b.hub.warning")}</p>
					<div className="hub-choice">
						<button
							type="button"
							className="settings-button"
							disabled={busy}
							onClick={() => void save()}
						>
							{t("platform6b.hub.save")}
						</button>
						<button type="button" className="settings-button" onClick={() => setReading(false)}>
							{t("platform6b.hub.cancel")}
						</button>
					</div>
				</div>
			)}
			{note}
		</>
	);
}

/** The gallery of B-85. It comes with Bloom: opening it asks nothing to the network. */
export default function CommunityHub() {
	const heading = useId();
	return (
		<div className="hub">
			{HUB_KINDS.map((kind) => (
				<section key={kind} aria-labelledby={`${heading}-${kind}`}>
					<h3 id={`${heading}-${kind}`}>{t(`platform6b.hub.kinds.${kind}`)}</h3>
					{kind === "look" && (
						<ul className="look-gallery">
							{ofKind("look").map((item) => (
								<Look key={item.id} item={item} />
							))}
						</ul>
					)}
					{kind === "profile" &&
						ofKind("profile").map((item) => <ProfileItem key={item.id} item={item} />)}
					{kind === "script" &&
						ofKind("script").map((item) => <Script key={item.id} item={item} />)}
				</section>
			))}
		</div>
	);
}
