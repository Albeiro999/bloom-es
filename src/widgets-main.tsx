import React from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary, StartOver } from "./components/ErrorBoundary";
import { Motion } from "./components/Motion";
import { fillMirror } from "./hooks/settingsMirror";
import { initI18n } from "./i18n";
import { Widgets } from "./Widgets";

document.addEventListener("contextmenu", (e) => e.preventDefault());

void fillMirror().then(async () => {
	await initI18n();
	ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
		<React.StrictMode>
			<Motion>
				<ErrorBoundary name="widgets" fallback={<StartOver />}>
					<Widgets />
				</ErrorBoundary>
			</Motion>
		</React.StrictMode>
	);
});
