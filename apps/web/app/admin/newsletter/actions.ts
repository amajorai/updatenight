"use server";

import type {
	AdminNewsletterOverview,
	NewsletterKind,
	SubscriberImportResult,
} from "@updatenight/types/newsletter";
import type {
	AdminIssueDetail,
	DraftResult,
	ImportWriteResult,
	IssueTextPatch,
	NewsletterWriteResult,
	SubscriberPage,
	SubscriberQuery,
} from "@updatenight/ui/components/admin/newsletter/newsletter-view";
import { runAction, runActionWith } from "@/src/lib/server-action";
import { adminApiJson, jsonInit, NewsletterApiError } from "./newsletter-fetch";

const BASE = "/api/admin/newsletter";

function issuePath(id: string, action?: string): string {
	const path = `${BASE}/issues/${encodeURIComponent(id)}`;
	return action ? `${path}/${action}` : path;
}

export async function fetchNewsletterOverview(): Promise<AdminNewsletterOverview> {
	return await adminApiJson<AdminNewsletterOverview>(BASE);
}

/** One issue with its email, or null when there is none with this id. */
export async function fetchNewsletterIssue(
	id: string
): Promise<AdminIssueDetail | null> {
	try {
		return await adminApiJson<AdminIssueDetail>(issuePath(id));
	} catch (error) {
		if (error instanceof NewsletterApiError && error.status === 404) {
			return null;
		}
		throw error;
	}
}

export async function fetchNewsletterSubscribers(
	query: SubscriberQuery
): Promise<SubscriberPage> {
	const params = new URLSearchParams({ page: String(query.page) });
	if (query.pageSize) {
		params.set("pageSize", String(query.pageSize));
	}
	if (query.q) {
		params.set("q", query.q);
	}
	if (query.status) {
		params.set("status", query.status);
	}
	return await adminApiJson<SubscriberPage>(
		`${BASE}/subscribers?${params.toString()}`
	);
}

export async function editNewsletterIssue(
	id: string,
	patch: IssueTextPatch
): Promise<NewsletterWriteResult> {
	return await runAction("The words could not be saved", () =>
		adminApiJson(issuePath(id), jsonInit("PATCH", patch))
	);
}

export async function makeNewsletterDraft(
	kind: NewsletterKind,
	replace: boolean
): Promise<DraftResult> {
	return await runActionWith("The draft could not be made", () =>
		adminApiJson<Pick<DraftResult, "issueId" | "status">>(
			`${BASE}/issues/draft`,
			jsonInit("POST", { kind, replace })
		)
	);
}

export async function makeNewsletterBanner(
	id: string
): Promise<NewsletterWriteResult> {
	return await runAction("The banner could not be made", () =>
		adminApiJson(issuePath(id, "banner"), jsonInit("POST"))
	);
}

export async function sendNewsletterTest(
	id: string
): Promise<NewsletterWriteResult> {
	return await runAction("The test email was not sent", () =>
		adminApiJson(issuePath(id, "test"), jsonInit("POST"))
	);
}

export async function haltNewsletterIssue(
	id: string
): Promise<NewsletterWriteResult> {
	return await runAction("The issue could not be stopped", () =>
		adminApiJson(issuePath(id, "halt"), jsonInit("POST"))
	);
}

export async function removeNewsletterSubscriber(
	id: string
): Promise<NewsletterWriteResult> {
	return await runAction("The reader could not be removed", () =>
		adminApiJson(
			`${BASE}/subscribers/${encodeURIComponent(id)}`,
			jsonInit("PATCH", { status: "unsubscribed" })
		)
	);
}

export async function importNewsletterWaitlist(
	dryRun: boolean
): Promise<ImportWriteResult> {
	return await runActionWith(
		"The old digest list was not imported",
		async () => ({
			result: await adminApiJson<SubscriberImportResult>(
				`${BASE}/import/waitlist`,
				jsonInit("POST", { dryRun })
			),
		})
	);
}
