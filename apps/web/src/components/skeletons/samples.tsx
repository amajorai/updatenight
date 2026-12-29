"use client";

import { CARD_PICTURE } from "@updatenight/ui/components/entry-card";
import { cn } from "@updatenight/ui/lib/utils";
import { PANEL_ACTION, PILL } from "@/src/components/gallery/gallery-classes";
import { Repeat } from "./content-skeleton";

/**
 * Samples for ContentSkeleton: the classes of the real cards and rows with
 * words of a usual length. Skullet draws bars over them; nobody reads them.
 */

/** A row of filter pills. */
export function PillsSample({
	className,
	labels,
}: {
	className?: string;
	labels: readonly string[];
}) {
	return (
		<div className={className}>
			{labels.map((label) => (
				<div className={cn(PILL, "bg-frame")} key={label}>
					{label}
				</div>
			))}
		</div>
	);
}

/** One gallery card of the catalog: the picture, the logo, name and tagline. */
export function EntryCardSample() {
	return (
		<div className="flex flex-col">
			<div className={CARD_PICTURE} />
			<div className="px-0.5 pt-3">
				<div className="flex items-center gap-3">
					<div className="size-9 shrink-0 rounded-[10px] bg-frame" />
					<p className="min-w-0 flex-1 truncate font-medium text-[14.5px] leading-5">
						Name of the tool
					</p>
				</div>
				<p className="mt-1 line-clamp-2 min-h-10 pl-12 text-[13px] leading-5">
					One plain sentence that says what the tool does and who it is for,
					over two lines.
				</p>
			</div>
		</div>
	);
}

/** A grid of catalog cards, in the columns of the list it stands for. */
export function EntryGridSample({
	className,
	count,
}: {
	className: string;
	count: number;
}) {
	return (
		<div className={cn("grid", className)}>
			<Repeat count={count}>
				{(index) => <EntryCardSample key={index} />}
			</Repeat>
		</div>
	);
}

/** One news card: the picture, who and when, the headline and the summary. */
export function NewsCardSample() {
	return (
		<div className="flex flex-col">
			<div className={CARD_PICTURE} />
			<p className="px-0.5 pt-3 text-[12.5px]">Name of the outlet, 3h ago</p>
			<p className="mt-1.5 line-clamp-2 px-0.5 font-medium text-[15.5px] leading-snug tracking-[-0.01em]">
				A headline of the usual length for a story, which runs on to a second
				line
			</p>
			<p className="mt-1.5 line-clamp-2 px-0.5 text-[13.5px] leading-relaxed">
				The first words of the story, enough to say what happened and why it
				matters to people who build things with these tools.
			</p>
		</div>
	);
}

/** Rows of a panel with a round mark, a name, its state and one action. */
export function MethodRowsSample({ rows }: { rows: number }) {
	return (
		<div className="space-y-4">
			<Repeat count={rows}>
				{(index) => (
					<div className="flex items-center gap-3" key={index}>
						<div className="size-10 shrink-0 rounded-full bg-background" />
						<div className="min-w-0 flex-1">
							<p className="font-medium text-[14px]">Method name</p>
							<p className="text-[13px]">Not set up yet</p>
						</div>
						<div className={PANEL_ACTION}>Connect</div>
					</div>
				)}
			</Repeat>
		</div>
	);
}
