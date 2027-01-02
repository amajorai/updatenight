import type { PublicIssue } from "@updatenight/types/newsletter";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { EYEBROW, QUIET_LINK } from "@/src/components/gallery/gallery-classes";
import { PageShell } from "@/src/components/page-shell";
import { IssueBanner } from "./issue-banner";
import { IssueSponsorBlock, IssueTrending } from "./issue-extras";
import {
	archiveHref,
	issueDateLabel,
	issueHref,
	KIND_LABELS,
} from "./issue-format";
import { IssueLocked } from "./issue-locked";
import { IssueNews } from "./issue-news";
import { PaidPlanLabel } from "./issue-row";
import { IssueTools } from "./issue-tools";
import { SubscribeField } from "./subscribe-field";

function IssueHeader({ issue }: { issue: PublicIssue }) {
	return (
		<header>
			<Link className={QUIET_LINK} href={archiveHref()}>
				<ArrowLeft aria-hidden="true" className="size-3.5" />
				All issues
			</Link>
			<p className={`${EYEBROW} mt-8 flex flex-wrap items-center gap-x-2`}>
				<span>{KIND_LABELS[issue.kind]}</span>
				<span aria-hidden="true">·</span>
				<time dateTime={issue.periodKey}>{issueDateLabel(issue)}</time>
			</p>
			<h1 className="mt-4 font-display font-normal text-[40px] text-foreground leading-[1.02] tracking-[-0.02em] sm:text-[58px]">
				{issue.subject}
			</h1>
			{issue.preheader && (
				<p className="mt-5 text-[17px] text-foreground/60 leading-relaxed">
					{issue.preheader}
				</p>
			)}
			{issue.locked && <PaidPlanLabel className="mt-5" />}
		</header>
	);
}

/** The end of every issue: the free weekly signup. */
function IssueSignup() {
	return (
		<section
			aria-labelledby="issue-signup"
			className="mt-20 rounded-3xl bg-frame px-6 py-10 text-center sm:px-10 sm:py-12"
		>
			<h2
				className="font-display font-normal text-[32px] text-foreground leading-none tracking-[-0.01em] sm:text-[40px]"
				id="issue-signup"
			>
				Get the next one by email
			</h2>
			<p className="mx-auto mt-3 max-w-md text-[15px] text-foreground/60 leading-relaxed">
				The weekly digest is free and comes every Saturday.
			</p>
			<SubscribeField fieldClassName="bg-background" source="issue-end" />
		</section>
	);
}

/**
 * One issue in the browser: the subject as a serif headline, the intro,
 * the numbered news, the tools, what people talk about and the sponsor. A
 * locked daily issue shows its subject and preheader and the way in.
 */
export function IssueView({
	issue,
	signedIn,
}: {
	issue: PublicIssue;
	signedIn: boolean;
}) {
	const content = issue.locked ? null : issue.content;
	return (
		<PageShell width="narrow">
			<article>
				<IssueHeader issue={issue} />
				<IssueBanner
					banner={issue.banner}
					className="mt-8 rounded-2xl"
					first
					sizes="(min-width: 768px) 720px, 100vw"
				/>
				{content ? (
					<>
						{content.intro && (
							<p className="mt-8 border-border border-t pt-8 text-[17.5px] text-foreground/85 leading-[1.7]">
								{content.intro}
							</p>
						)}
						<IssueNews news={content.news} />
						<IssueTools tools={content.tools} />
						<IssueTrending trending={content.trending} />
						{content.sponsor && <IssueSponsorBlock sponsor={content.sponsor} />}
					</>
				) : (
					<IssueLocked path={issueHref(issue.slug)} signedIn={signedIn} />
				)}
			</article>
			<IssueSignup />
		</PageShell>
	);
}
