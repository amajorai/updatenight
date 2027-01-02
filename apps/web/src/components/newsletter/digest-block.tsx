"use client";

import { cn } from "@updatenight/ui/lib/utils";
import { useId, useState } from "react";
import type { SubscribeSource } from "@/src/lib/newsletter";
import { memberDigestView } from "./member-signup";
import { SubscribeField } from "./subscribe-field";
import { useMemberDigest } from "./use-member-digest";

/**
 * The weekly digest signup in the text of a page, for a reader who came from
 * a search and may not come back. Render it only while the newsletter is
 * public. A member who gets the digest already does not see it, except right
 * after joining here. The footer leaves its own signup out while this one is
 * on the page (`data-digest-block`).
 */
export function DigestBlock({
	className,
	source,
	title,
}: {
	className?: string;
	source: SubscribeSource;
	title: string;
}) {
	const titleId = useId();
	const member = useMemberDigest();
	// Decided once, when the settings are first there: joining in this block
	// must not take the block away.
	const [hidden, setHidden] = useState<boolean | null>(null);
	if (hidden === null && member.status === "ready") {
		setHidden(
			memberDigestView(member.me, member.account.verified).kind === "subscribed"
		);
	}
	if (hidden) {
		return null;
	}
	return (
		<section
			aria-labelledby={titleId}
			className={cn("rounded-2xl bg-frame p-4 sm:p-5", className)}
			data-digest-block=""
		>
			<h2 className="font-medium text-[15.5px] text-foreground" id={titleId}>
				{title}
			</h2>
			<p className="mt-1 text-[14px] text-foreground/60 leading-relaxed">
				The best new tools and news, one short email a week. Free.
			</p>
			<SubscribeField
				className="mx-0 mt-3.5"
				fieldClassName="bg-background"
				source={source}
			/>
		</section>
	);
}
