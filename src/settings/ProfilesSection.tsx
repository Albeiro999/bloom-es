import { useState } from "react";
import { Plus, X } from "lucide-react";
import { t, useTranslation } from "../i18n";
import {
	NORMAL_PROFILE_ID,
	isValidTime,
	parseProfiles,
	type Profile,
	type ProfileRule
} from "../profiles";

const ROW_CONTENT_INDENT = "40px";

interface ProfilesSectionProps {
	profiles: string;
	active: string;
	onSave: (name: string) => Promise<void>;
	onRemove: (id: string) => void;
	onRules: (id: string, rules: ProfileRule[]) => void;
}

function RuleEditor({
	rule,
	onChange,
	onRemove
}: {
	rule: ProfileRule;
	onChange: (rule: ProfileRule) => void;
	onRemove: () => void;
}) {
	const timeInput = (label: string, value: string, set: (value: string) => void) => (
		<input
			type="time"
			className="settings-select"
			aria-label={label}
			title={label}
			value={value}
			onChange={(e) => isValidTime(e.target.value) && set(e.target.value)}
		/>
	);
	return (
		<div className="extra-folder-row">
			<span className="extra-folder-name">
				{rule.kind === "time" ? t("settings.general.profilesRuleTime") : t("settings.general.profilesRuleApp")}
			</span>
			{rule.kind === "time" ? (
				<>
					{timeInput(t("settings.general.profilesRuleFrom"), rule.from, (from) =>
						onChange({ ...rule, from })
					)}
					{timeInput(t("settings.general.profilesRuleTo"), rule.to, (to) => onChange({ ...rule, to }))}
				</>
			) : (
				<input
					type="text"
					className="settings-select"
					style={{ flex: 1, minWidth: 0 }}
					placeholder={t("settings.general.profilesRuleAppPlaceholder")}
					defaultValue={rule.exe}
					onBlur={(e) => {
						const exe = e.target.value.trim();
						if (exe && exe !== rule.exe) onChange({ ...rule, exe });
					}}
					onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
				/>
			)}
			<button
				type="button"
				className="extra-folder-remove"
				title={t("settings.general.profilesRuleRemove")}
				onClick={onRemove}
			>
				<X size={14} strokeWidth={2} />
			</button>
		</div>
	);
}

function ProfileCard({
	profile,
	isActive,
	onRemove,
	onRules
}: {
	profile: Profile;
	isActive: boolean;
	onRemove: () => void;
	onRules: (rules: ProfileRule[]) => void;
}) {
	const isNormal = profile.id === NORMAL_PROFILE_ID;
	const setRule = (index: number, rule: ProfileRule) =>
		onRules(profile.rules.map((r, i) => (i === index ? rule : r)));
	return (
		<div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
			<div className="extra-folder-row">
				<span className="extra-folder-name">
					{isNormal ? t("settings.general.profilesNormal") : profile.name}
				</span>
				{isActive && (
					<span className="extra-folder-path">{t("settings.general.profilesActive")}</span>
				)}
				{!isNormal && (
					<button
						type="button"
						className="extra-folder-remove"
						title={t("settings.general.profilesDelete")}
						onClick={onRemove}
					>
						<X size={14} strokeWidth={2} />
					</button>
				)}
			</div>
			{isNormal ? (
				<span className="setting-desc">{t("settings.general.profilesNormalDesc")}</span>
			) : (
				<>
					{profile.rules.length === 0 && (
						<span className="setting-desc">{t("settings.general.profilesNoRules")}</span>
					)}
					{profile.rules.map((rule, index) => (
						<RuleEditor
							key={`${index}-${rule.kind}-${rule.kind === "app" ? rule.exe : ""}`}
							rule={rule}
							onChange={(next) => setRule(index, next)}
							onRemove={() => onRules(profile.rules.filter((_, i) => i !== index))}
						/>
					))}
					<div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
						<button
							type="button"
							className="folder-chip add"
							onClick={() =>
								onRules([...profile.rules, { kind: "time", from: "22:00", to: "06:00" }])
							}
						>
							<Plus size={13} strokeWidth={2} />
							{t("settings.general.profilesAddTimeRule")}
						</button>
						<button
							type="button"
							className="folder-chip add"
							onClick={() => onRules([...profile.rules, { kind: "app", exe: "" }])}
						>
							<Plus size={13} strokeWidth={2} />
							{t("settings.general.profilesAddAppRule")}
						</button>
					</div>
				</>
			)}
		</div>
	);
}

/** Profile list with their rules, plus a form to save the current setup as a new one. */
export function ProfilesSection({ profiles, active, onSave, onRemove, onRules }: ProfilesSectionProps) {
	useTranslation();
	const [name, setName] = useState("");
	const [error, setError] = useState("");
	const list = parseProfiles(profiles);
	const canSave = name.trim() !== "";

	const save = async () => {
		if (!canSave) return;
		try {
			await onSave(name.trim());
			setName("");
			setError("");
		} catch (e) {
			setError(t("settings.general.profilesSaveFailed", { error: String(e) }));
		}
	};

	return (
		<div
			className="setting-item"
			style={{
				flexDirection: "column",
				alignItems: "stretch",
				gap: "12px",
				paddingLeft: ROW_CONTENT_INDENT
			}}
		>
			{list.length === 0 && (
				<span className="setting-desc">{t("settings.general.profilesEmpty")}</span>
			)}
			{list.map((profile) => (
				<ProfileCard
					key={profile.id}
					profile={profile}
					isActive={profile.id === active || (!active && profile.id === NORMAL_PROFILE_ID)}
					onRemove={() => onRemove(profile.id)}
					onRules={(rules) => onRules(profile.id, rules)}
				/>
			))}
			<div className="manual-city-input" style={{ margin: "4px 0" }}>
				<div className="city-input-row">
					<input
						type="text"
						placeholder={t("settings.general.profilesName")}
						value={name}
						maxLength={40}
						onChange={(e) => setName(e.target.value)}
						onKeyDown={(e) => e.key === "Enter" && void save()}
					/>
				</div>
			</div>
			<button
				type="button"
				className="folder-chip add"
				disabled={!canSave}
				style={{ opacity: canSave ? 1 : 0.4, cursor: canSave ? "pointer" : "default", alignSelf: "flex-start" }}
				onClick={() => void save()}
			>
				<Plus size={13} strokeWidth={2} />
				{t("settings.general.profilesSaveCurrent")}
			</button>
			{error && (
				<span className="setting-desc" role="alert">
					{error}
				</span>
			)}
		</div>
	);
}
