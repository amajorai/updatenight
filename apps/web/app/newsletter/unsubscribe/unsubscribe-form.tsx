"use client";

import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useState } from "react";
import {
	type LeaveCopy,
	leaveCopy,
} from "@/src/components/newsletter/leave-messages";
import {
	afterLeaving,
	type LeaveState,
	leaveStateOf,
} from "@/src/components/newsletter/leave-state";
import { LinkNeeded } from "@/src/components/newsletter/link-needed";
import {
	NewsletterNotice,
	NOTICE_LINK,
} from "@/src/components/newsletter/newsletter-notice";
import {
	linkIsBroken,
	useEmailToken,
	useTokenLoad,
} from "@/src/components/newsletter/use-token-load";
import { NoticeSkeleton } from "@/src/components/skeletons/notice-skeleton";
import {
	getPreferences,
	getUnsubscribe,
	type NewsletterResult,
	unsubscribe,
} from "@/src/lib/newsletter";

const RETRY = "That did not work. Please try again.";

/**
 * Reads who the link is for and, for the status, the reader's settings: an
 * address that never confirmed gets other words than a reader (leave-state.ts).
 * Both reads change nothing. The page works without the settings.
 */
async function loadLeaveState(
	token: string
): Promise<NewsletterResult<LeaveState>> {
	const [state, preferences] = await Promise.all([
		getUnsubscribe(token),
		getPreferences(token),
	]);
	return state.ok
		? { ok: true, data: leaveStateOf(state.data, preferences) }
		: state;
}

function InvalidLink() {
	return (
		<NewsletterNotice
			text="Open the unsubscribe link from the email again. If it still does not work, reply to the email and we will remove the address by hand."
			title="This unsubscribe link is not valid"
		/>
	);
}

/** How to get the digest again, around the one link that does it. */
function WayBack({
	back,
	token,
}: {
	back: NonNullable<LeaveCopy["back"]>;
	token: string;
}) {
	const href =
		back.to === "settings"
			? `/newsletter/preferences?token=${encodeURIComponent(token)}`
			: "/newsletter";
	return (
		<p className="text-muted-foreground text-sm">
			{back.before}{" "}
			<Link className={NOTICE_LINK} href={href}>
				{back.link}
			</Link>{" "}
			{back.after}
		</p>
	);
}

/**
 * `wayBack` is false while the newsletter is not public: the settings and
 * signup pages the way back links to are not served then.
 */
export function UnsubscribeForm({ wayBack }: { wayBack: boolean }) {
	const token = useEmailToken();
	const [loaded, setLoaded] = useTokenLoad(token, loadLeaveState);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [linkBroken, setLinkBroken] = useState(false);

	// Opening the page changes nothing: mail scanners open links too. Only
	// the button below unsubscribes.
	async function onLeave(state: LeaveState) {
		setWorking(true);
		setError(null);
		const result = await unsubscribe(token);
		setWorking(false);
		if (result.ok) {
			setLoaded(afterLeaving(state));
			return;
		}
		if (linkIsBroken(result.reason)) {
			setLinkBroken(true);
			return;
		}
		setError(RETRY);
	}

	if (linkBroken) {
		return <InvalidLink />;
	}
	if (loaded.state === "no-link") {
		return (
			<LinkNeeded next="If you already unsubscribed, that stays in effect. If not, open the unsubscribe link in the email again, or reply to the email and we will remove the address by hand." />
		);
	}
	if (loaded.state === "loading") {
		return <NoticeSkeleton label="Checking the link" />;
	}
	if (loaded.state === "failed") {
		if (linkIsBroken(loaded.reason)) {
			return <InvalidLink />;
		}
		return (
			<NewsletterNotice
				text="Please try again in a few minutes, or reply to the email and we will remove the address by hand."
				title="Unsubscribing is not available right now"
			/>
		);
	}

	const state = loaded.data;
	const copy = leaveCopy(state);
	const { button, text, title } = copy;
	const back = wayBack ? copy.back : null;
	if (!(button || back)) {
		return <NewsletterNotice text={text} title={title} />;
	}
	return (
		<NewsletterNotice text={text} title={title}>
			{button && (
				<div className="space-y-3">
					<Button
						className="w-full"
						disabled={working}
						onClick={() => onLeave(state)}
						type="button"
					>
						{working ? button.working : button.idle}
					</Button>
					{error && (
						<p className="text-destructive text-sm" role="alert">
							{error}
						</p>
					)}
				</div>
			)}
			{back && <WayBack back={back} token={token} />}
		</NewsletterNotice>
	);
}
