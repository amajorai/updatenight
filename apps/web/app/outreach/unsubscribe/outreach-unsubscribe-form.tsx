"use client";

import { Button } from "@updatenight/ui/components/button";
import { useState } from "react";
import { LinkNeeded } from "@/src/components/newsletter/link-needed";
import { NewsletterNotice } from "@/src/components/newsletter/newsletter-notice";
import {
	linkIsBroken,
	useEmailToken,
	useTokenLoad,
} from "@/src/components/newsletter/use-token-load";
import { NoticeSkeleton } from "@/src/components/skeletons/notice-skeleton";
import {
	getOutreachOptOut,
	stopOutreachMail,
} from "@/src/lib/outreach-opt-out";

function InvalidLink() {
	return (
		<NewsletterNotice
			text='Open the link from the email again, or reply to the email with "no thanks".'
			title="This unsubscribe link is not valid"
		/>
	);
}

/** Stops the mails to the address that the link was sent to. */
export function OutreachUnsubscribeForm() {
	const token = useEmailToken();
	const [loaded, setLoaded] = useTokenLoad(token, getOutreachOptOut);
	const [working, setWorking] = useState(false);
	const [failed, setFailed] = useState(false);
	const [linkBroken, setLinkBroken] = useState(false);

	// Opening the page changes nothing: mail scanners open links too. Only
	// the button below stops the mails.
	async function onStop() {
		setWorking(true);
		setFailed(false);
		const result = await stopOutreachMail(token);
		setWorking(false);
		if (result.ok) {
			setLoaded(result.data);
			return;
		}
		if (linkIsBroken(result.reason)) {
			setLinkBroken(true);
			return;
		}
		setFailed(true);
	}

	if (linkBroken) {
		return <InvalidLink />;
	}
	if (loaded.state === "no-link") {
		return (
			<LinkNeeded next="If you already stopped these emails, that stays in effect. If not, open the link in the email again." />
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
				text='Please try again in a few minutes, or reply to the email with "no thanks".'
				title="Unsubscribing is not available right now"
			/>
		);
	}
	if (loaded.data.unsubscribed) {
		return (
			<NewsletterNotice
				text="We will not write to this address about your project again."
				title="You are unsubscribed"
			/>
		);
	}
	return (
		<NewsletterNotice
			text="We will not write to this address about your project again."
			title="Stop these emails?"
		>
			<div className="space-y-3">
				<Button
					className="w-full"
					disabled={working}
					onClick={onStop}
					type="button"
				>
					{working ? "Stopping" : "Stop these emails"}
				</Button>
				{failed && (
					<p className="text-destructive text-sm" role="alert">
						That did not work. Please try again.
					</p>
				)}
			</div>
		</NewsletterNotice>
	);
}
