"use client";

import type { MySocialLinks } from "@updatenight/types/social-links";
import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";
import { mySocialLinks, useLiveState } from "@/src/lib/live-state";
import { loadMySocialLinks } from "@/src/lib/social-links";
import { BlueskyForm } from "./bluesky-form";
import { LinkedAccounts } from "./linked-accounts";
import { MastodonForm } from "./mastodon-form";
import { RecentCopies } from "./recent-copies";
import { useLinkOutcome } from "./use-link-outcome";

const SECTION_ID = "account-socials";
/** How often the page asks again while a copy is on its way. */
const COPY_CHECK_MS = 4000;
const COPY_CHECKS = 15;

/**
 * The "Linked accounts" section of the account page: link Bluesky and
 * Mastodon, unlink them, and see where the copies of your posts went. Left
 * out while the server has linked accounts off, like the Alerts section.
 */
export function SocialLinkSettings({
	initial,
}: {
	initial: MySocialLinks | null;
}) {
	// A change made in this tab wins over the page Back replays from before it.
	const data = useLiveState(mySocialLinks, "me") ?? initial;
	const onSaved = useCallback(
		(next: MySocialLinks) => mySocialLinks.set("me", next),
		[]
	);
	const [checking, setChecking] = useState(initial === null);
	const [off, setOff] = useState(false);
	const [retrying, setRetrying] = useState(false);
	const [retryFailed, setRetryFailed] = useState(false);
	useLinkOutcome(SECTION_ID);

	const read = useCallback(async () => {
		const next = await loadMySocialLinks();
		if (next === "off") {
			setOff(true);
		} else if (next) {
			mySocialLinks.sync("me", next);
		}
		return next !== null;
	}, []);

	useEffect(() => {
		// Read here when the page could not, or when this tab holds an earlier
		// answer, such as the one the composer read.
		if (initial && !mySocialLinks.get("me")) {
			return;
		}
		read().then(() => setChecking(false));
	}, [initial, read]);

	const moving =
		data?.recent.some(
			(copy) => copy.status === "queued" || copy.status === "sending"
		) ?? false;
	useEffect(() => {
		if (!moving) {
			return;
		}
		let left = COPY_CHECKS;
		const timer = window.setInterval(() => {
			left -= 1;
			if (left <= 0) {
				window.clearInterval(timer);
			}
			read();
		}, COPY_CHECK_MS);
		return () => window.clearInterval(timer);
	}, [moving, read]);

	async function retry() {
		setRetrying(true);
		setRetryFailed(!(await read()));
		setRetrying(false);
	}

	if (off || (checking && !data)) {
		return null;
	}

	return (
		<section aria-labelledby={SECTION_ID} className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id={SECTION_ID}>
				Linked accounts
			</h2>
			<p className="mb-5 text-muted-foreground text-xs leading-relaxed">
				Your new posts can go to your own Bluesky and Mastodon accounts as well,
				as text with a link back to the post here. You pick the accounts each
				time you post. Photos and replies are not sent. Deleting a post here
				does not delete it there.
			</p>
			{data ? (
				<div className="divide-y divide-border">
					{data.accounts.length > 0 && (
						<LinkedAccounts accounts={data.accounts} onSaved={onSaved} />
					)}
					{data.allowed ? (
						<>
							<BlueskyForm onSaved={onSaved} />
							<MastodonForm />
						</>
					) : (
						<p className="py-5 text-[13.5px] text-foreground/70 leading-relaxed first:pt-0 last:pb-0">
							{data.accounts.length > 0
								? "Your posts no longer go to these accounts, because that comes with Pro."
								: "Linked accounts come with Pro."}{" "}
							<Link
								className="font-medium text-foreground underline underline-offset-2 hover:no-underline"
								href="/pricing"
							>
								See plans
							</Link>
						</p>
					)}
					{data.recent.length > 0 && (
						<RecentCopies
							allowed={data.allowed}
							copies={data.recent}
							onSaved={onSaved}
						/>
					)}
				</div>
			) : (
				<div className="space-y-3">
					<p className="text-foreground/70 text-sm">
						Your linked accounts could not be loaded right now.
					</p>
					<Button
						disabled={retrying}
						onClick={retry}
						size="sm"
						type="button"
						variant="outline"
					>
						{retrying ? "Loading" : "Try again"}
					</Button>
					{retryFailed && (
						<p className="text-destructive text-sm" role="alert">
							That did not work. Please try again in a few minutes.
						</p>
					)}
				</div>
			)}
		</section>
	);
}
