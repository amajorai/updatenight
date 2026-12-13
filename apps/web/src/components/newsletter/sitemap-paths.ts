import type { IssueSummary } from "@updatenight/types/newsletter";
import { issuesPath, readIssuePage } from "@/src/lib/newsletter";
import { publicFetch } from "@/src/lib/public-api";
import type { SitemapPath } from "@/src/lib/seo/sitemap";
import { SEO_REVALIDATE } from "@/src/lib/seo/sitemap-data";
import { issueHref, NEWSLETTER_PATH } from "./issue-format";

/** Issues per call while the sitemap walks the archive (the API maximum). */
const SITEMAP_ISSUE_PAGE = 50;
/** A stop for the walk: 40 pages of 50 weekly issues is 38 years. */
const MAX_SITEMAP_PAGES = 40;

/**
 * The newsletter page and its weekly issues for the sitemap. Daily issues
 * are for paid plans and are not indexed, so they are left out.
 */
export function newsletterSitemapPaths(
	issues: readonly IssueSummary[]
): SitemapPath[] {
	const paths: SitemapPath[] = [{ path: NEWSLETTER_PATH, priority: "0.7" }];
	for (const issue of issues) {
		if (issue.kind !== "weekly") {
			continue;
		}
		paths.push({
			path: issueHref(issue.slug),
			lastmod: issue.sentAt ?? undefined,
			priority: "0.5",
		});
	}
	return paths;
}

/**
 * Every sent weekly issue, newest first. When the API stops answering
 * part way, the issues read so far are listed and the next rebuild of the
 * sitemap adds the rest.
 */
export async function loadNewsletterSitemap(): Promise<SitemapPath[]> {
	const issues: IssueSummary[] = [];
	let before: string | null = null;
	for (let page = 0; page < MAX_SITEMAP_PAGES; page += 1) {
		let data: unknown;
		try {
			data = await publicFetch<unknown>(
				`/api/newsletter${issuesPath({ kind: "weekly", before, limit: SITEMAP_ISSUE_PAGE })}`,
				{ revalidate: SEO_REVALIDATE }
			);
		} catch {
			break;
		}
		const read = readIssuePage(data);
		if (!read) {
			break;
		}
		issues.push(...read.issues);
		if (!read.nextBefore) {
			break;
		}
		before = read.nextBefore;
	}
	return newsletterSitemapPaths(issues);
}
