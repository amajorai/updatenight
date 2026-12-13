import type { Metadata } from "next";
import { FollowListView } from "@/src/components/follows/follow-list-view";
import { listPageOf } from "@/src/lib/follows";
import { loadFollowList } from "@/src/lib/follows-server";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Followers",
};

export default async function PublisherFollowersPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<{ page?: string | string[] }>;
}) {
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const list = await loadFollowList(
		"publisher",
		slug,
		"followers",
		listPageOf(query.page)
	);
	return (
		<FollowListView
			kind="publisher"
			list={list}
			tab="followers"
			targetKey={slug}
		/>
	);
}
