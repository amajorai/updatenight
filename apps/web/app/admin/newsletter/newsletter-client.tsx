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
	type NewsletterWriteResult,
} from "@updatenight/ui/components/admin/newsletter/newsletter-view";
import { saveBlob } from "@/src/lib/download-file";
import { guardActions } from "@/src/lib/two-step/confirm";
import {
	editNewsletterIssue,
	fetchNewsletterIssue,
	fetchNewsletterOverview,
	fetchNewsletterSubscribers,
	haltNewsletterIssue,
	importNewsletterWaitlist,
	makeNewsletterBanner,
	makeNewsletterDraft,
	removeNewsletterSubscriber,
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

/** Saves the CSV of every reader as a file (see subscribers.csv/route.ts). */
async function downloadCsv(): Promise<NewsletterWriteResult> {
	try {
		const response = await fetch(`${PAGE}/subscribers.csv`, {
			cache: "no-store",
		});
		if (!response.ok) {
			return { ok: false, error: await response.text() };
		}
		saveBlob(await response.blob(), "update-night-subscribers.csv");
		return { ok: true };
	} catch {
		return {
			ok: false,
			error: "The list did not arrive. Check the connection.",
		};
	}
}

// The API asks for a second step before mail goes out or a list leaves the
// site; the two links are plain values, so they stay outside the guard.
const guarded = guardActions({
	downloadCsv,
	editIssue: editNewsletterIssue,
	halt: haltNewsletterIssue,
	importCsv,
	importWaitlist: importNewsletterWaitlist,
	issue: fetchNewsletterIssue,
	makeBanner: makeNewsletterBanner,
	makeDraft: makeNewsletterDraft,
	overview: fetchNewsletterOverview,
	removeSubscriber: removeNewsletterSubscriber,
	sendTest: sendNewsletterTest,
	subscribers: fetchNewsletterSubscribers,
});

const newsletterApi: NewsletterApi = {
	...guarded,
	issueHref: (id) => `${PAGE}/issues/${encodeURIComponent(id)}`,
	overviewHref: PAGE,
};

export function NewsletterClient() {
	return <NewsletterView api={newsletterApi} />;
}

export function IssueClient({ id }: { id: string }) {
	return <IssueView api={newsletterApi} id={id} />;
}
