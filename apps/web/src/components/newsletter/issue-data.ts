import "server-only";
import type {
	NewsletterKind,
	PublicIssue,
} from "@updatenight/types/newsletter";
import { cache } from "react";
import { isNotFoundError } from "@/src/lib/api-error";
import {
	ISSUE_PAGE_SIZE,
	type IssuePage,
	issuesPath,
	readIssuePage,
	readMyNewsletter,
} from "@/src/lib/newsletter";
import { serverFetch } from "@/src/lib/server-api";

/**
 * What the newsletter pages read on the server. Each call sends the
 * visitor's cookie, because a daily issue opens only for a paid plan.
 */

/**
 * One issue of the archive, or null for an unknown slug. Cached for the
 * request, so the metadata and the page share one call. A failed call
 * throws, so the route shows its error state instead of a 404.
 */
export const fetchIssue = cache(
	async (slug: string): Promise<PublicIssue | null> => {
		try {
			return await serverFetch<PublicIssue>(
				`/api/newsletter/issues/${encodeURIComponent(slug)}`
			);
		} catch (error) {
			if (isNotFoundError(error)) {
				return null;
			}
			throw error;
		}
	}
);

/** The first page of the archive, or null when the API cannot answer. */
export async function fetchArchivePage(
	kind: NewsletterKind | undefined
): Promise<IssuePage | null> {
	try {
		const data = await serverFetch<unknown>(
			`/api/newsletter${issuesPath({ kind, limit: ISSUE_PAGE_SIZE })}`
		);
		return readIssuePage(data);
	} catch {
		// null, not an empty list, so a failed call never looks like "no issues yet".
		return null;
	}
}

/**
 * True when the visitor's plan includes the daily digest. A visitor who is
 * signed out, or whose plan cannot be read, sees the lock labels.
 */
export async function fetchDailyAvailable(): Promise<boolean> {
	try {
		const data = readMyNewsletter(
			await serverFetch<unknown>("/api/newsletter/me")
		);
		return data?.dailyAvailable ?? false;
	} catch {
		return false;
	}
}
