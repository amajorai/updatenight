"use client";

import { useState } from "react";
import { CadenceEditor } from "@/src/components/newsletter/cadence-editor";
import { LinkNeeded } from "@/src/components/newsletter/link-needed";
import { NewsletterNotice } from "@/src/components/newsletter/newsletter-notice";
import {
	linkIsBroken,
	useEmailToken,
	useTokenLoad,
} from "@/src/components/newsletter/use-token-load";
import {
	type CadenceChoice,
	getPreferences,
	type MyNewsletterSaved,
	type NewsletterResult,
	savePreferences,
} from "@/src/lib/newsletter";

/** Saves by the token of the email link; a link never sends a confirmation. */
async function saveByToken(
	token: string,
	choice: CadenceChoice
): Promise<NewsletterResult<MyNewsletterSaved>> {
	const result = await savePreferences(token, choice);
	return result.ok
		? { ok: true, data: { preferences: result.data, confirmationSent: false } }
		: result;
}

function InvalidLink() {
	return (
		<NewsletterNotice
			text="Open the email settings link at the bottom of any issue again. If it still does not work, reply to the email and we will change it by hand."
			title="This settings link is not valid"
		/>
	);
}

export function PreferencesForm() {
	const token = useEmailToken();
	const [loaded, setLoaded] = useTokenLoad(token, getPreferences);
	const [linkBroken, setLinkBroken] = useState(false);

	if (linkBroken) {
		return <InvalidLink />;
	}
	if (loaded.state === "no-link") {
		return (
			<LinkNeeded next="What you saved is kept. To change it again, open the email settings link at the bottom of any issue." />
		);
	}
	if (loaded.state === "loading") {
		return <NewsletterNotice text="One moment." title="Loading" />;
	}
	if (loaded.state === "failed") {
		if (linkIsBroken(loaded.reason)) {
			return <InvalidLink />;
		}
		return (
			<NewsletterNotice
				text="Please try again in a few minutes, or reply to the email and we will change it by hand."
				title="Email settings are not available right now"
			/>
		);
	}
	const preferences = loaded.data;
	return (
		<NewsletterNotice
			text={`Choose what Update Night sends to ${preferences.email}.`}
			title="Email settings"
		>
			<CadenceEditor
				dailyAvailable={preferences.dailyAvailable}
				onFailure={(reason) => {
					const broken = linkIsBroken(reason);
					if (broken) {
						setLinkBroken(true);
					}
					return broken;
				}}
				onSave={(choice) => saveByToken(token, choice)}
				onSaved={(saved) => {
					// A save by link always answers the reader's row.
					if (saved.preferences) {
						setLoaded(saved.preferences);
					}
				}}
				preferences={preferences}
			/>
		</NewsletterNotice>
	);
}
