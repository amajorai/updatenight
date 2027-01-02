import type { PublicIssue } from "@updatenight/types/newsletter";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/src/components/json-ld";
import { fetchIssue } from "@/src/components/newsletter/issue-data";
import {
	issueHref,
	KIND_LABELS,
} from "@/src/components/newsletter/issue-format";
import { IssueView } from "@/src/components/newsletter/issue-view";
import { getServerSession } from "@/src/lib/auth-server";
import {
	newsletterPageMetadata,
	requireNewsletterPublic,
} from "@/src/lib/newsletter-public";
import { issueJsonLd } from "@/src/lib/seo/community-jsonld";
import { buildMetadata } from "@/src/lib/seo/metadata";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface IssuePageProps {
	params: Promise<{ slug: string }>;
}

// Daily issues are for paid plans, so most visitors (and every crawler) only
// see their subject: they stay out of the index.
const isIndexed = (issue: PublicIssue) => issue.kind !== "daily";

export const generateMetadata = newsletterPageMetadata(
	async ({ params }: IssuePageProps): Promise<Metadata> => {
		const { slug } = await params;
		const issue = await fetchIssue(slug);
		if (!issue) {
			return NOT_FOUND_METADATA;
		}
		return buildMetadata({
			title: issue.subject,
			description: issue.preheader || KIND_LABELS[issue.kind],
			image: issue.banner?.url,
			imageAlt: issue.banner?.alt,
			path: issueHref(issue.slug),
			type: "article",
			publishedTime: issue.sentAt ?? undefined,
			noindex: !isIndexed(issue),
		});
	}
);

export default async function NewsletterIssuePage({ params }: IssuePageProps) {
	requireNewsletterPublic();
	const { slug } = await params;
	const issue = await fetchIssue(slug);
	if (!issue) {
		notFound();
	}
	// The session matters only for a locked issue: sign in, or see the plans.
	const signedIn = issue.locked ? (await getServerSession()) !== null : true;
	return (
		<>
			{isIndexed(issue) && <JsonLd data={issueJsonLd(issue)} />}
			<IssueView issue={issue} signedIn={signedIn} />
		</>
	);
}
