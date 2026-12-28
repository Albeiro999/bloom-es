/** The shape of the rows to come, while a panel's list loads. */
export function Skeleton({ rows, label }: { rows: number; label?: string }) {
	return (
		<ul className="qp-skeleton" role="status" aria-label={label}>
			{Array.from({ length: rows }, (_, i) => (
				<li key={i} aria-hidden="true">
					<i />
					<i />
				</li>
			))}
		</ul>
	);
}
