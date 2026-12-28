import { Component, useEffect, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { t } from "../i18n";

interface ErrorBoundaryProps {
	/** Where it is, for the log. */
	name: string;
	/** Shown instead of the notice with "Restart", for a failure that leaves the rest working. */
	fallback?: ReactNode;
	children: ReactNode;
}

/**
 * Instead of the notice, where a window only takes clicks on what it had drawn:
 * it starts over by itself. At once, unless it had just started: a failure that
 * comes back each time must not go round and round.
 */
export function StartOver() {
	useEffect(() => {
		const wait = performance.now() > 60_000 ? 0 : 20_000;
		const timer = setTimeout(() => location.reload(), wait);
		return () => clearTimeout(timer);
	}, []);
	return null;
}

/** Keeps a failure in one part of Bloom from leaving the whole window blank. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { failed: boolean }> {
	state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch(error: unknown) {
		console.error(`Bloom failed in "${this.props.name}":`, error);
	}

	render() {
		if (!this.state.failed) return this.props.children;
		if (this.props.fallback !== undefined) return this.props.fallback;
		return (
			<div
				role="alert"
				style={{
					position: "fixed",
					left: "50%",
					top: 12,
					transform: "translateX(-50%)",
					display: "flex",
					alignItems: "center",
					gap: 12,
					padding: "8px 8px 8px 16px",
					borderRadius: 18,
					background: "#111318",
					color: "#fff",
					font: "500 12px/1.4 'Segoe UI Variable Text', 'Segoe UI', sans-serif",
					pointerEvents: "auto"
				}}
			>
				{t("ui.errorBoundary.title")}
				<button
					type="button"
					onClick={() => invoke("restart_bloom").catch(console.error)}
					style={{
						border: 0,
						borderRadius: 11,
						padding: "6px 12px",
						background: "#fff",
						color: "#111318",
						font: "inherit",
						fontWeight: 600,
						cursor: "pointer"
					}}
				>
					{t("ui.errorBoundary.restart")}
				</button>
			</div>
		);
	}
}
