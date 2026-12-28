import { useState } from "react";

interface ConfirmButtonProps {
	label: string;
	/** What the button says once pressed, and what will happen if it is pressed again. */
	confirm: string;
	warning: string;
	disabled?: boolean;
	onConfirm: () => void;
}

/** A button of the panels for what can't be undone: the first press only asks. */
export function ConfirmButton({
	label,
	confirm,
	warning,
	disabled,
	onConfirm
}: ConfirmButtonProps) {
	const [asked, setAsked] = useState(false);
	return (
		<>
			<button
				type="button"
				className={`qp-btn${asked ? " is-danger" : ""}`}
				disabled={disabled}
				onBlur={() => setAsked(false)}
				// A finger leaves with every tap.
				onPointerLeave={(e) => e.pointerType === "mouse" && setAsked(false)}
				onClick={(e) => {
					// The second press of a double click confirms nothing.
					if (e.detail > 1) return;
					setAsked(!asked);
					if (asked) onConfirm();
				}}
			>
				{asked ? confirm : label}
			</button>
			<span className="qp-note qp-warning" role="status">
				{asked && warning}
			</span>
		</>
	);
}
