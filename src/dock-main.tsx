import React from "react";
import ReactDOM from "react-dom/client";
import Dock from "./Dock";
import { Motion } from "./components/Motion";
import { ErrorBoundary, StartOver } from "./components/ErrorBoundary";
import { fillMirror } from "./hooks/settingsMirror";
import { initI18n } from "./i18n";
import { loadCatalog } from "./bloomIcons/catalog";
import "./Dock.css";

document.addEventListener("contextmenu", (e) => e.preventDefault());

void fillMirror().then(async () => {
	await Promise.all([
		initI18n(),
		localStorage.getItem("bloom-dock-icon-style") === "bloom" && loadCatalog()
	]);
	ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
		<React.StrictMode>
			<Motion>
				<ErrorBoundary name="dock" fallback={<StartOver />}>
					<Dock />
				</ErrorBoundary>
			</Motion>
		</React.StrictMode>
	);
});
