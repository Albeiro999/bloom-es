import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "framer-motion";
import Dock from "./Dock";
import { ErrorBoundary, StartOver } from "./components/ErrorBoundary";
import { fillMirror } from "./hooks/settingsMirror";
import { initI18n } from "./i18n";
import "./Dock.css";

document.addEventListener("contextmenu", (e) => e.preventDefault());

void fillMirror().then(async () => {
	await initI18n();
	ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
		<React.StrictMode>
			<MotionConfig reducedMotion="user">
				<ErrorBoundary name="dock" fallback={<StartOver />}>
					<Dock />
				</ErrorBoundary>
			</MotionConfig>
		</React.StrictMode>
	);
});
