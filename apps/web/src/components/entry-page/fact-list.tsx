import type { ReactNode } from "react";
import { RULED } from "@/src/components/gallery/gallery-classes";

/** One line of a fact sheet: its label and its value. */
export type Fact = [label: string, value: ReactNode];

/**
 * The short fact sheet beside the write-up of an entry. A long value, such as
 * the name of a foundation, goes on to a second line and is never cut off.
 */
export function FactList({ facts }: { facts: Fact[] }) {
	return (
		<dl className={`${RULED} divide-y divide-border text-[14px]`}>
			{facts.map(([label, value]) => (
				<div className="flex justify-between gap-4 px-4 py-3" key={label}>
					<dt className="shrink-0 text-foreground/60">{label}</dt>
					<dd className="min-w-0 break-words text-right text-foreground">
						{value}
					</dd>
				</div>
			))}
		</dl>
	);
}
