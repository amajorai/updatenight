import Link from "next/link";
import type { ReactNode } from "react";
import {
	QUIET_LINK,
	SECTION_TITLE,
} from "@/src/components/gallery/gallery-classes";

/** A short note in the right rail of the builder network, in a soft frame. */
export function RailNote({
	children,
	href,
	linkLabel,
	title,
}: {
	children: ReactNode;
	href?: string;
	linkLabel?: string;
	title: string;
}) {
	return (
		<section className="rounded-2xl bg-frame p-5">
			<h2 className={SECTION_TITLE}>{title}</h2>
			<p className="mt-1.5 text-[13.5px] text-foreground/55 leading-relaxed">
				{children}
			</p>
			{href && linkLabel && (
				<Link className={`${QUIET_LINK} mt-3`} href={href}>
					{linkLabel}
				</Link>
			)}
		</section>
	);
}
