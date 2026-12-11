import type { ThreadItem } from "@updatenight/types";
import { EntryLogoTile } from "@updatenight/ui/components/entry-card-media";
import { cn } from "@updatenight/ui/lib/utils";
import { Newspaper } from "lucide-react";
import Link from "next/link";
import { TimeAgo } from "@/src/components/time-ago";
import { THREAD_LINE } from "./thread-model";

const KIND_LABELS: Record<string, string> = {
	"component-library": "Library",
	mcp: "MCP server",
	skill: "Skill",
	tool: "Tool",
};

/** What the item is, as a few words over its title. */
function itemLabel(item: ThreadItem): string {
	if (item.target.itemType === "news") {
		return item.source ? `News · ${item.source}` : "News";
	}
	return (item.kind && KIND_LABELS[item.kind]) || "Tool";
}

/**
 * The news story or catalog entry a thread hangs from, at the top of the
 * thread like the first post: a tile where the picture goes, the title and
 * a line of what it says. Its title opens the item's page.
 */
export function ThreadItemHead({
	item,
	line = false,
}: {
	item: ThreadItem;
	/** Draws the line down to the first post under it. */
	line?: boolean;
}) {
	return (
		<div className="flex gap-3">
			<div className="flex shrink-0 flex-col items-center">
				{item.target.itemType === "news" ? (
					<span
						aria-hidden="true"
						className="flex size-10 items-center justify-center rounded-xl bg-frame text-foreground/55"
					>
						<Newspaper className="size-[18px]" />
					</span>
				) : (
					<EntryLogoTile
						className="size-10 rounded-xl text-[15px]"
						name={item.title}
					/>
				)}
				{line && <span aria-hidden="true" className={THREAD_LINE} />}
			</div>
			<div className={cn("min-w-0 flex-1", line ? "pb-5" : "pb-1")}>
				<p className="flex min-w-0 items-center gap-1.5 text-[13.5px] text-foreground/45 leading-5">
					<span className="truncate">{itemLabel(item)}</span>
					{item.publishedAt && (
						<>
							<span aria-hidden="true" className="text-foreground/30">
								·
							</span>
							<TimeAgo className="shrink-0" value={item.publishedAt} />
						</>
					)}
				</p>
				<Link
					className="mt-0.5 block rounded-sm font-semibold text-[15px] text-foreground leading-snug outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
					href={item.path}
				>
					{item.title}
				</Link>
				{item.summary && (
					<p className="mt-1 line-clamp-2 text-[14px] text-foreground/60 leading-relaxed">
						{item.summary}
					</p>
				)}
			</div>
		</div>
	);
}
