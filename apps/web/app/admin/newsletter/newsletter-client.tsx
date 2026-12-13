"use client";

import type {
	SubscriberImportRequest,
	SubscriberImportResult,
} from "@updatenight/types/newsletter";
import { IssueView } from "@updatenight/ui/components/admin/newsletter/issue-view";
import {
	type ImportWriteResult,
	type NewsletterApi,
	NewsletterView,
} from "@updatenight/ui/components/admin/newsletter/newsletter-view";
import {
	editNewsletterIssue,
	fetchNewsletterIssue,
	fetchNewsletterOverview,
	fetchNewsletterSubscribers,
	haltNewsletterIssue,
	importNewsletterWaitlist,
	makeNewsletterDraft,
	removeNewsletterSubscriber,
	sendNewsletterIssue,
	sendNewsletterTest,
} from "./actions";

const PAGE = "/admin/newsletter";

/**
 * Sends a subscriber list to this app's import route (see import/route.ts:
 * a list may be larger than a server action takes).
 */
async function importCsv(
	request: SubscriberImportRequest
): Promise<ImportWriteResult> {
	try {
		const response = await fetch(`${PAGE}/import`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(request),
		});
		const body = (await response.json()) as
			| SubscriberImportResult
			| { error?: string };
		if (!response.ok) {
			return {
				ok: false,
				error:
					"error" in body && body.error
						? body.error
						: "The import did not work",
			};
		}
		return { ok: true, result: body as SubscriberImportResult };
	} catch {
		return {
			ok: false,
			error: "The import did not reach the server. Check the connection.",
		};
	}
}

const newsletterApi: NewsletterApi = {
	csvHref: `${PAGE}/subscribers.csv`,
	editIssue: editNewsletterIssue,
	halt: haltNewsletterIssue,
	importCsv,
	importWaitlist: importNewsletterWaitlist,
	issue: fetchNewsletterIssue,
	issueHref: (id) => `${PAGE}/issues/${encodeURIComponent(id)}`,
	makeDraft: makeNewsletterDraft,
	overview: fetchNewsletterOverview,
	overviewHref: PAGE,
	removeSubscriber: removeNewsletterSubscriber,
	sendNow: sendNewsletterIssue,
	sendTest: sendNewsletterTest,
	subscribers: fetchNewsletterSubscribers,
};

export function NewsletterClient() {
	return <NewsletterView api={newsletterApi} />;
}

export function IssueClient({ id }: { id: string }) {
	return <IssueView api={newsletterApi} id={id} />;
}
