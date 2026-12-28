import { Fragment, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BellRing } from "lucide-react";
import { Switch } from "./controls";
import { SettingRow } from "./SettingRow";
import { AgentAlert, AgentLogo } from "../components/AgentAlert";
import { AGENT_NAMES, type Agent, type AgentAlertKind } from "../agentAlerts";
import { t, useTranslation } from "../i18n";
import { errorMessage } from "../errorMessages";
import "./AgentIntegrations.css";

interface Integration {
	agent: Agent;
	installed: boolean;
	needs_update: boolean;
	verified_at: number | null;
	path: string;
}
interface BridgeStatus {
	error: string | null;
	integrations: Integration[];
}

export function AgentIntegrations({
	enabled,
	onToggle
}: {
	enabled: boolean;
	onToggle: () => void;
}) {
	useTranslation();
	const [status, setStatus] = useState<BridgeStatus | null>(null);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<Agent | "preview" | "">("");
	const [error, setError] = useState("");
	const [previewWidth, setPreviewWidth] = useState(264);
	const [previewAgent, setPreviewAgent] = useState<Agent>("claude");
	const [previewKind, setPreviewKind] = useState<AgentAlertKind>("working");
	const [previewActivity, setPreviewActivity] = useState("thinking");
	const [previewStarted, setPreviewStarted] = useState(Date.now);
	const [setupAgent, setSetupAgent] = useState<Agent | null>(null);
	useEffect(() => {
		let disposed = false;
		const refresh = () =>
			invoke<BridgeStatus>("agent_alert_status")
				.then((value) => {
					if (!disposed) setStatus(value);
				})
				.catch((e) => {
					console.error("Could not read the agent integrations:", e);
					if (!disposed) setError(errorMessage(e, t("agentIntegrations.failed")));
				});
		void refresh();
		const timer = setInterval(() => void refresh(), 3000);
		return () => {
			disposed = true;
			clearInterval(timer);
		};
	}, []);
	const configure = async (integration: Integration) => {
		setBusy(true);
		setError("");
		setMessage("");
		const installing = !integration.installed || integration.needs_update;
		try {
			await invoke("configure_agent_alert", {
				agent: integration.agent,
				install: installing
			});
			setStatus(await invoke<BridgeStatus>("agent_alert_status"));
			setSetupAgent(installing ? integration.agent : null);
			if (integration.agent === "codex" && installing) {
				setMessage("");
				await invoke("open_app", { appName: "codex://settings" }).catch((e) => {
					console.error("Failed to open Codex settings:", e);
					setError(t("dock.actionFailed"));
				});
				return;
			}
			setMessage(installing ? "" : integration.agent);
		} catch (e) {
			console.error("Could not set up the agent:", e);
			setError(errorMessage(e, t("agentIntegrations.failed")));
		} finally {
			setBusy(false);
		}
	};
	// The backend's reason is its own English: it goes to the console.
	useEffect(() => {
		if (status?.error) console.error("Agent bridge:", status.error);
	}, [status?.error]);
	const setupIntegration = status?.integrations.find(
		(integration) =>
			integration.installed &&
			!integration.needs_update &&
			setupAgent === integration.agent &&
			integration.verified_at == null
	);
	const openCodexSettings = async () => {
		try {
			await invoke("open_app", { appName: "codex://settings" });
		} catch (e) {
			console.error("Failed to open Codex settings:", e);
			setError(t("dock.actionFailed"));
		}
	};
	const test = async () => {
		setError("");
		try {
			await invoke("test_agent_alert", {
				agent: previewAgent,
				kind: previewKind,
				activity: previewKind === "working" ? previewActivity : null
			});
			setMessage("preview");
		} catch (e) {
			console.error("Could not send the test alert:", e);
			setError(errorMessage(e, t("agentIntegrations.failed")));
		}
	};
	return (
		<>
			<div className="setting-group">
				<SettingRow
					previewId="agent-alerts"
					icon={BellRing}
					label={t("agentIntegrations.group")}
					desc={t("agentIntegrations.description")}
				>
					<Switch checked={enabled} onChange={onToggle} />
				</SettingRow>
			</div>
			<div className="agent-preview" role="group" aria-label={t("agentIntegrations.previewLabel")}>
				<div className="agent-preview-pill" style={{ width: `min(${previewWidth}px, 100%)` }}>
					<AgentAlert
						key={previewAgent}
						alert={{
							agent: previewAgent,
							session: "preview",
							project: t("agentIntegrations.previewProject"),
							kind: previewKind,
							activity: previewActivity as
								| "thinking"
								| "reading"
								| "editing"
								| "running"
								| "working",
							started: previewStarted,
							received: Date.now()
						}}
						onWidthChange={setPreviewWidth}
					/>
				</div>
				<div className="agent-preview-controls">
					<select
						className="settings-select"
						aria-label={t("agentIntegrations.previewAgent")}
						value={previewAgent}
						onChange={(e) => setPreviewAgent(e.target.value as Agent)}
					>
						{Object.entries(AGENT_NAMES).map(([id, label]) => (
							<option key={id} value={id}>
								{label}
							</option>
						))}
					</select>
					<select
						className="settings-select"
						aria-label={t("agentIntegrations.previewEvent")}
						value={previewKind === "working" ? previewActivity : previewKind}
						onChange={(e) => {
							const value = e.target.value;
							if (["thinking", "reading", "editing", "running", "working"].includes(value)) {
								if (previewKind !== "working") setPreviewStarted(Date.now());
								setPreviewKind("working");
								setPreviewActivity(value);
							} else setPreviewKind(value as AgentAlertKind);
						}}
					>
						<option value="thinking">{t("agentActivity.thinking")}</option>
						<option value="reading">{t("agentActivity.reading")}</option>
						<option value="editing">{t("agentActivity.editing")}</option>
						<option value="running">{t("agentActivity.running")}</option>
						<option value="working">{t("agentActivity.working")}</option>
						<option value="ready">{t("agentActivity.ready")}</option>
						<option value="attention">{t("agentActivity.attention")}</option>
						<option value="error">{t("agentActivity.error")}</option>
					</select>
					<button
						type="button"
						className="settings-button"
						disabled={!enabled}
						onClick={() => void test()}
					>
						{t("agentIntegrations.test")}
					</button>
				</div>
			</div>
			<h2 className="setting-group-label">{t("agentIntegrations.connectGroup")}</h2>
			<div className="setting-group agent-integrations">
				{status?.integrations.map((integration) => {
					const {
						agent,
						installed,
						needs_update: needsUpdate,
						verified_at: verifiedAt
					} = integration;
					const isSetup = setupIntegration?.agent === agent;
					return (
						<Fragment key={agent}>
							<div className="setting-item" data-preview-id={`agent-${agent}`}>
								<AgentLogo agent={agent} />
								<div className="setting-info">
									<span className="setting-label">{AGENT_NAMES[agent]}</span>
									<span className="setting-desc" title={integration.path}>
										{needsUpdate
											? agent === "opencode"
												? t("agentIntegrations.updateOpenCode")
												: installed
													? t("agentIntegrations.oldConnection")
													: t("agentIntegrations.updateActivity")
											: installed
												? verifiedAt != null
													? t("agentIntegrations.connected")
													: t("agentIntegrations.awaiting")
												: agent === "opencode"
													? t("agentIntegrations.plugin")
													: agent === "codex"
														? t("agentIntegrations.codexApproval")
														: t("agentIntegrations.hooks")}
									</span>
								</div>
								{installed && !needsUpdate && verifiedAt == null && (
									<button
										type="button"
										className="settings-button"
										aria-expanded={isSetup}
										onClick={() => setSetupAgent(isSetup ? null : agent)}
									>
										{t("agentIntegrations.help")}
									</button>
								)}
								<button
									type="button"
									className={needsUpdate ? "settings-button agent-update" : "settings-button"}
									disabled={busy || !!status.error}
									onClick={() => void configure(integration)}
								>
									{needsUpdate
										? installed
											? t("agentIntegrations.updateConnection")
											: t("agentIntegrations.update")
										: installed
											? t("agentIntegrations.disconnect")
											: agent === "codex"
												? t("agentIntegrations.setup")
												: t("agentIntegrations.connect")}
								</button>
							</div>
							{isSetup && (
								<section
									className="setting-more"
									aria-label={t("agentIntegrations.setupLabel", { agent: AGENT_NAMES[agent] })}
								>
									<ol className="agent-setup-steps">
										<li>
											<span className="agent-setup-number">1</span>
											<div className="setting-info">
												<span className="setting-label">
													{agent === "codex"
														? t("agentIntegrations.allowHooks")
														: t("agentIntegrations.restart", { agent: AGENT_NAMES[agent] })}
												</span>
												<span className="setting-desc">
													{agent === "codex"
														? t("agentIntegrations.reviewHooks")
														: agent === "opencode"
															? t("agentIntegrations.restartOpenCode")
															: t("agentIntegrations.restartDescription")}
												</span>
											</div>
											{agent === "codex" && (
												<button
													type="button"
													className="settings-button"
													onClick={() => void openCodexSettings()}
												>
													{t("agentIntegrations.openCodex")}
												</button>
											)}
										</li>
										<li>
											<span className="agent-setup-number">2</span>
											<div className="setting-info">
												<span className="setting-label">{t("agentIntegrations.sendPrompt")}</span>
												<span className="setting-desc">
													{t("agentIntegrations.verifyDescription")}
												</span>
											</div>
										</li>
									</ol>
								</section>
							)}
						</Fragment>
					);
				})}
				{!status && !error && <p className="agent-note">{t("agentIntegrations.loading")}</p>}
			</div>
			{message && (
				<p className="agent-note" role="status">
					{message === "preview"
						? t("agentIntegrations.previewSent")
						: t("agentIntegrations.disconnected", { agent: AGENT_NAMES[message] })}
				</p>
			)}
			{(error || status?.error) && (
				<p className="agent-note is-error" role="alert">
					{error || errorMessage(status?.error, t("agentIntegrations.failed"))}
				</p>
			)}
			<p className="agent-note">
				{t("agentIntegrations.configurationNote")} {t("agentIntegrations.activityNote")}
			</p>
		</>
	);
}
