"use client";

import type { CommunityPost } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { Clock } from "lucide-react";
import { REPORT_REASONS } from "@/src/components/card-feedback/report-dialog";

/** What the author reads: what it is and why it was stopped. */
function heldText({ article, held, type }: CommunityPost): string {
	const reply = type === "reply" ? "reply" : "post";
	const noun = article ? "article" : reply;
	const reason = REPORT_REASONS.find(
		({ value }) => value === held?.reason
	)?.label;
	return `Only you can see this ${noun}. Our automatic check stopped it${
		reason ? ` (${reason})` : ""
	}. A person will read it and decide.`;
}

/**
 * On the author's own post that the automatic check hides until an admin has
 * read it. Nothing shows for any other post, and nobody else gets a held one.
 */
export function HeldNote({
	className,
	post,
}: {
	className?: string;
	post: CommunityPost;
}) {
	if (!post.held) {
		return null;
	}
	return (
		<div
			className={cn(
				"rounded-2xl bg-frame px-4 py-3 text-[13.5px] leading-5",
				className
			)}
			data-held-note=""
		>
			<p className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
				<Clock aria-hidden="true" className="size-4 shrink-0" />
				Waiting for review
			</p>
			<p className="mt-1 text-foreground/70">{heldText(post)}</p>
		</div>
	);
}
