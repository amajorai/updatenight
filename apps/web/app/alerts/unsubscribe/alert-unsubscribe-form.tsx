"use client";

import type { EmailAlertType } from "@updatenight/types/alerts";
import { Button } from "@updatenight/ui/components/button";
import Link from "next/link";
import { useState } from "react";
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
import { getAlertEmailLink, turnOffAlertEmail } from "@/src/lib/alert-mail";

const WORDS: Record<EmailAlertType, { ask: string; off: string }> = {
	follow: {
		ask: "You will no longer get an email when someone follows you.",
		off: "You no longer get an email when someone follows you.",
	},
	job: {
		ask: "You will no longer get an email when a new job fits you.",
		off: "You no longer get an email when a new job fits you.",
	},
	reply: {
		ask: "You will no longer get an email when someone replies to your post.",
		off: "You no longer get an email when someone replies to your post.",
	},
};

function AccountLink({ before }: { before: string }) {
	return (
		<p className="text-muted-foreground text-sm">
			{before}{" "}
			<Link className={NOTICE_LINK} href="/account">
				your account
			</Link>
			.
		</p>
	);
}

function InvalidLink() {
	return (
		<NewsletterNotice
			text="Open the link from the email again. You can also turn these emails off yourself."
			title="This unsubscribe link is not valid"
		>
			<AccountLink before="Your alert settings are in" />
		</NewsletterNotice>
	);
}

/** Turns off one kind of alert mail, whichever the link is from. */
export function AlertUnsubscribeForm() {
	const token = useEmailToken();
	const [loaded, setLoaded] = useTokenLoad(token, getAlertEmailLink);
	const [working, setWorking] = useState(false);
	const [failed, setFailed] = useState(false);
	const [linkBroken, setLinkBroken] = useState(false);

	// Opening the page changes nothing: mail scanners open links too. Only
	// the button below turns the mails off.
	async function onTurnOff() {
		setWorking(true);
		setFailed(false);
		const result = await turnOffAlertEmail(token);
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
			<LinkNeeded next="If you already turned these emails off, that stays in effect. If not, open the link in the email again.">
				<AccountLink before="You can also turn them off in" />
			</LinkNeeded>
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
				text="Please try again in a few minutes."
				title="Unsubscribing is not available right now"
			>
				<AccountLink before="You can also turn these emails off in" />
			</NewsletterNotice>
		);
	}

	const { type, unsubscribed } = loaded.data;
	if (unsubscribed) {
		return (
			<NewsletterNotice text={WORDS[type].off} title="These emails are off">
				<AccountLink before="You can turn them on again in" />
			</NewsletterNotice>
		);
	}
	return (
		<NewsletterNotice text={WORDS[type].ask} title="Turn these emails off?">
			<div className="space-y-3">
				<Button
					className="w-full"
					disabled={working}
					onClick={onTurnOff}
					type="button"
				>
					{working ? "Turning off" : "Turn off"}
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
