import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ArticleDesk } from "@/src/components/articles/article-desk";
import { PageShell } from "@/src/components/page-shell";
import { articleEditPath, isArticleId } from "@/src/lib/articles";
import { getServerSession } from "@/src/lib/auth-server";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = { robots: NO_INDEX, title: "Edit article" };

/** The editor of a saved article. The API gives the words to its writer only. */
export default async function EditArticlePage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	if (!isArticleId(id)) {
		notFound();
	}
	if (!(await getServerSession())) {
		redirect(`/login?redirect=${encodeURIComponent(articleEditPath(id))}`);
	}
	return (
		<PageShell width="narrow">
			<ArticleDesk id={id.toLowerCase()} />
		</PageShell>
	);
}
