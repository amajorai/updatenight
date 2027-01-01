import { count } from "@/src/lib/insight-text";

const percent = (part: number, whole: number) =>
	whole > 0 ? Math.round((part / whole) * 100) : 0;

export interface Share {
	label: string;
	value: number;
}

/** Names, each with its count and its share of the whole as a thin bar. */
export function ShareList({
	rows,
	whole,
}: {
	rows: readonly Share[];
	whole: number;
}) {
	return (
		<ul className="space-y-4">
			{rows.map(({ label, value }) => {
				const share = percent(value, whole);
				return (
					<li key={label}>
						<div className="flex justify-between gap-3 text-[14px]">
							<span className="text-foreground/75">{label}</span>
							<span className="text-foreground tabular-nums">
								{count(value)}{" "}
								<span className="text-foreground/60">({share}%)</span>
							</span>
						</div>
						<div
							aria-hidden="true"
							className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-foreground/10"
						>
							<div
								className="h-full rounded-full bg-foreground/60"
								style={{ width: `${share}%` }}
							/>
						</div>
					</li>
				);
			})}
		</ul>
	);
}
