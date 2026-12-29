"use client";

import type { SocialLinkOutcome } from "@updatenight/types/social-links";
import { useEffect } from "react";
import { toast } from "sonner";
import { readLinkOutcome } from "@/src/lib/social-links";

const PROBLEMS: Record<Exclude<SocialLinkOutcome, "linked">, string> = {
	denied: "The link was not allowed on your Mastodon server.",
	expired: "That link has expired. Start again from here.",
	failed: "Your Mastodon server did not finish the link. Please try again.",
	limit: "You have linked the most accounts already. Unlink one first.",
	plan: "Linked accounts come with Pro.",
};

/**
 * Says how a Mastodon link ended when the member comes back from their
 * server, shows the section, and clears the address, so a reload or Back does
 * not say it again.
 */
export function useLinkOutcome(sectionId: string) {
	useEffect(() => {
		const outcome = readLinkOutcome(window.location.search);
		if (!outcome) {
			return;
		}
		window.history.replaceState(
			window.history.state,
			"",
			window.location.pathname
		);
		document.getElementById(sectionId)?.scrollIntoView({ block: "center" });
		if (outcome === "linked") {
			toast.success("Mastodon account linked");
		} else {
			toast.error(PROBLEMS[outcome]);
		}
	}, [sectionId]);
}
