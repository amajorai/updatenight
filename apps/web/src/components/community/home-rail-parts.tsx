import Link from "next/link";
import type { ReactNode } from "react";
import {
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";

/** One row of a rail block: a picture, then the name and a line. */
export const ROW =
	"flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-frame-hover";

/** One block of the rail: a soft frame with a title and a link to all. */
export function RailSection({
	children,
	href,
	linkLabel,
	title,
}: {
	children: ReactNode;
	href: string;
	linkLabel: string;
	title: string;
}) {
	return (
		<section className="rounded-2xl bg-frame p-4">
			<div className="mb-2 flex items-baseline justify-between gap-3 px-2">
				<h2 className={SECTION_TITLE}>{title}</h2>
				<Link className={QUIET_LINK} href={href}>
					{linkLabel}
				</Link>
			</div>
			{children}
		</section>
	);
}

/** Name and one line under it, for a row of the rail. */
export function RowText({ line, name }: { line: string; name: string }) {
	return (
		<span className="min-w-0 flex-1">
			<span className="block truncate font-medium text-[13.5px]">{name}</span>
			<span className="mt-0.5 block truncate text-[12px] text-foreground/50">
				{line}
			</span>
		</span>
	);
}
