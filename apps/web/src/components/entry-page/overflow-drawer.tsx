"use client";

import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerItem,
	DropDrawerTrigger,
} from "@updatenight/ui/components/drop-drawer";
import { cn } from "@updatenight/ui/lib/utils";
import { MoreHorizontal } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

/** The round "…" button of the overflow row. */
export const MORE_BUTTON =
	"inline-flex size-10 items-center justify-center rounded-full bg-frame text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring";

/** One folded action, as a row of the phone drawer. */
export interface FoldRow {
	/** The real link, button or share summary, kept mounted out of sight. */
	control: HTMLElement;
	/** Set for a link: the row is that link. */
	href?: string;
	icon: SVGElement | null;
	id: string;
	label: string;
	rel?: string;
	target?: string;
}

/**
 * The folded actions as rows, read from where they are kept mounted: each
 * one's first link, button or summary, its name and its icon.
 */
export function readFoldRows(stash: HTMLElement): FoldRow[] {
	const rows: FoldRow[] = [];
	for (const box of stash.querySelectorAll<HTMLElement>("[data-fold-id]")) {
		const control = box.querySelector<HTMLElement>("a[href], summary, button");
		const id = box.dataset.foldId;
		const label =
			box.dataset.foldLabel ||
			control?.getAttribute("aria-label")?.trim() ||
			control?.textContent?.trim();
		if (!(control && id && label)) {
			continue;
		}
		const link = control instanceof HTMLAnchorElement ? control : null;
		rows.push({
			control,
			href: link?.href,
			icon: control.querySelector("svg"),
			id,
			label,
			rel: link?.rel || undefined,
			target: link?.target || undefined,
		});
	}
	return rows;
}

/** A copy of the action's own icon, drawn in the row's icon size and colour. */
function FoldIcon({ svg }: { svg: SVGElement | null }) {
	const ref = useRef<HTMLSpanElement>(null);
	useEffect(() => {
		const box = ref.current;
		if (!(box && svg)) {
			return;
		}
		const copy = svg.cloneNode(true) as SVGElement;
		copy.removeAttribute("class");
		copy.setAttribute("aria-hidden", "true");
		box.replaceChildren(copy);
	}, [svg]);
	return <span aria-hidden="true" className="contents" ref={ref} />;
}

/**
 * The "…" menu on phones: a bottom drawer with a row per folded action. The
 * actions themselves stay mounted out of sight (in `stash`), so what they
 * open (the share sheet, the Request update dialog) lives on after the
 * drawer closes. A link row is the link itself; any other row waits for the
 * drawer to slide away, then presses the real control, so the next sheet
 * never opens on top of this one.
 */
export function OverflowDrawer({
	stash,
}: {
	stash: RefObject<HTMLDivElement | null>;
}) {
	const [rows, setRows] = useState<FoldRow[]>([]);
	return (
		<DropDrawer
			onOpenChange={(open) => {
				if (open && stash.current) {
					setRows(readFoldRows(stash.current));
				}
			}}
		>
			<DropDrawerTrigger
				aria-label="More actions"
				className={cn(MORE_BUTTON, "data-popup-open:bg-frame-hover")}
			>
				<MoreHorizontal aria-hidden="true" className="size-4" />
			</DropDrawerTrigger>
			<DropDrawerContent aria-label="More actions">
				{rows.map((row) =>
					row.href ? (
						<DropDrawerItem
							key={row.id}
							render={
								// biome-ignore lint/a11y/useAnchorContent: the row's icon and name are its content
								<a href={row.href} rel={row.rel} target={row.target} />
							}
						>
							<FoldIcon svg={row.icon} />
							{row.label}
						</DropDrawerItem>
					) : (
						<DropDrawerItem afterClose={() => row.control.click()} key={row.id}>
							<FoldIcon svg={row.icon} />
							{row.label}
						</DropDrawerItem>
					)
				)}
			</DropDrawerContent>
		</DropDrawer>
	);
}
