import type { ArticleDraftSummary } from "@updatenight/types";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArticleDrafts } from "@/src/components/articles/article-drafts";
import { BackButton } from "@/src/components/back-button";
import { PRIMARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { PageShell } from "@/src/components/page-shell";
import {
	ARTICLE_DRAFTS_API,
	ARTICLE_DRAFTS_PATH,
	NEW_ARTICLE_PATH,
} from "@/src/lib/articles";
import { getServerSession } from "@/src/lib/auth-server";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Article drafts",
};

export default async function ArticleDraftsPage() {
	if (!(await getServerSession())) {
		redirect(`/login?redirect=${encodeURIComponent(ARTICLE_DRAFTS_PATH)}`);
	}
	// The list asks again by itself, and says so when that fails too.
	const initial = await serverFetch<{ drafts: ArticleDraftSummary[] }>(
		ARTICLE_DRAFTS_API
	)
		.then(({ drafts }) => drafts)
		.catch(() => null);
	return (
		<PageShell width="narrow">
			<div className="mb-5 flex items-center gap-2">
				<BackButton fallback="/" />
				<h1 className="min-w-0 flex-1 truncate font-semibold text-[17px] text-foreground">
					Article drafts
				</h1>
				<Link className={`${PRIMARY_ACTION} h-9 px-4`} href={NEW_ARTICLE_PATH}>
					Write an article
				</Link>
			</div>
			<ArticleDrafts initial={initial} />
		</PageShell>
	);
}
