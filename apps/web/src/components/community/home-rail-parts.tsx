import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SECTION_TITLE } from "@/src/components/gallery/gallery-classes";

/**
 * The frame of a rail card. It keeps only a thin edge, so the rows and the
 * buttons inside reach almost to it, and their corners (16px) sit in step
 * with the frame's (22px less the 6px edge).
 */
export const CARD = "rounded-[22px] bg-frame p-1.5";

/** The inset of a card's own words, the same as a row's, so they line up. */
export const CARD_TEXT = "px-2.5";

/** One row of a rail card: a picture, then the name and a line. */
export const ROW =
	"flex items-center gap-3 rounded-2xl px-2.5 py-2 outline-none transition-colors hover:bg-frame-hover focus-visible:bg-frame-hover";

/** The one action of a card, as wide as the card, a soft pill on the frame. */
export const CARD_ACTION =
	"mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-background font-medium text-[13.5px] text-foreground outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The title row of a card, with the quiet link to all on the right. Its arrow,
 * without the empty room in the icon, ends where the card's words end.
 */
export function CardHeader({
	href,
	linkLabel,
	title,
}: {
	href: string;
	linkLabel: string;
	title: string;
}) {
	return (
		<div
			className={`${CARD_TEXT} flex items-center justify-between gap-3 pt-2.5 pb-1.5`}
		>
			<h2 className={SECTION_TITLE}>{title}</h2>
			<Link
				className="-mr-[7px] inline-flex items-center gap-0.5 rounded-full py-0.5 pr-0.5 pl-1 text-[13px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
				href={href}
				// Next.js 16.4.5 loads a filtered page ahead again and again, without
				// end, while the link is on screen (#703).
				prefetch={href.includes("?") ? false : undefined}
			>
				{linkLabel}
				<ChevronRight aria-hidden="true" className="size-3.5" />
			</Link>
		</div>
	);
}

/** One card of the rail: a title, a link to all, and its rows. */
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
		<section className={CARD}>
			<CardHeader href={href} linkLabel={linkLabel} title={title} />
			{children}
		</section>
	);
}

/** Name and one line under it, for a row of the rail. */
export function RowText({
	line,
	mark,
	name,
}: {
	line: ReactNode;
	/** A small mark after the name, which stays when the name is cut. */
	mark?: ReactNode;
	name: string;
}) {
	return (
		<span className="min-w-0 flex-1">
			<span className="flex items-center gap-1 font-medium text-[13.5px] leading-5">
				<span className="truncate">{name}</span>
				{mark}
			</span>
			<span className="block truncate text-[12.5px] text-foreground/60 leading-[18px]">
				{line}
			</span>
		</span>
	);
}
