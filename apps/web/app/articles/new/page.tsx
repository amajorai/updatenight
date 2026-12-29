import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArticleDesk } from "@/src/components/articles/article-desk";
import { PageShell } from "@/src/components/page-shell";
import { NEW_ARTICLE_PATH } from "@/src/lib/articles";
import { getServerSession } from "@/src/lib/auth-server";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Write an article",
};

export default async function NewArticlePage() {
	if (!(await getServerSession())) {
		redirect(`/login?redirect=${encodeURIComponent(NEW_ARTICLE_PATH)}`);
	}
	return (
		<PageShell width="narrow">
			<ArticleDesk />
		</PageShell>
	);
}
