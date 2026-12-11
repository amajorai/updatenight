import Link from "next/link";
import type { ReactNode } from "react";
import {
	CARD,
	CARD_ACTION,
	CARD_TEXT,
} from "@/src/components/community/home-rail-parts";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";

/**
 * A short note in the right rail of the builder network: the card of the
 * home rail, with the same edge, inset and full-width action.
 */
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
	const action =
		href && linkLabel ? (
			<Link className={CARD_ACTION} href={href}>
				{linkLabel}
			</Link>
		) : null;
	return (
		<section className={CARD}>
			<div className={`${CARD_TEXT} pt-2.5 ${action ? "" : "pb-2.5"}`}>
				<h2 className={SECTION_TITLE}>{title}</h2>
				<p className="mt-1 text-[13px] text-foreground/60 leading-5">
					{children}
				</p>
			</div>
			{action}
		</section>
	);
}
