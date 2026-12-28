import { AgentIntegrations } from "./AgentIntegrations";
import "./IntegrationsTab.css";

interface IntegrationsTabProps {
	agentAlertsEnabled: boolean;
	onToggleAgentAlerts: () => void;
}

export function IntegrationsTab({ agentAlertsEnabled, onToggleAgentAlerts }: IntegrationsTabProps) {
	return <AgentIntegrations enabled={agentAlertsEnabled} onToggle={onToggleAgentAlerts} />;
}
