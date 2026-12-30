import type { PostInsights, PostStats } from "@updatenight/types";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { InsightPostView } from "@/src/components/insights/insight-post-view";
import { ApiError } from "@/src/lib/api-error";
import { getServerSession } from "@/src/lib/auth-server";
import { statsDaysOf } from "@/src/lib/follows";
import { insightPostPath } from "@/src/lib/insight-paths";
import { postInsightsApiPath } from "@/src/lib/post-insights";
import { serverFetch } from "@/src/lib/server-api";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = { robots: NO_INDEX, title: "Post insights" };

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** One own post's insights; the API refuses anyone but its author. */
export default async function InsightPostPage({
	params,
	searchParams,
}: {
	params: Promise<{ id: string }>;
	searchParams: Promise<{ days?: string | string[] }>;
}) {
	const [{ id }, query] = await Promise.all([params, searchParams]);
	if (!OBJECT_ID.test(id)) {
		notFound();
	}
	const basePath = insightPostPath(id);
	const session = await getServerSession();
	if (!session) {
		redirect(`/login?redirect=${encodeURIComponent(basePath)}`);
	}
	const days = statsDaysOf(query.days);
	let stats: PostStats;
	let insights: PostInsights;
	try {
		[stats, insights] = await Promise.all([
			serverFetch<PostStats>(`/api/follow-stats/post/${id}?days=${days}`),
			serverFetch<PostInsights>(postInsightsApiPath(id)),
		]);
	} catch (error) {
		if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
			notFound();
		}
		throw error;
	}
	return (
		<InsightPostView basePath={basePath} insights={insights} stats={stats} />
	);
}
