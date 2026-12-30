import type { Metadata } from "next";
import { FollowListView } from "@/src/components/follows/follow-list-view";
import { listPageOf } from "@/src/lib/follows";
import { loadFollowList } from "@/src/lib/follows-server";
import { redirectFromEarlierList } from "@/src/lib/person-redirect";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Followers",
};

export default async function PersonFollowersPage({
	params,
	searchParams,
}: {
	params: Promise<{ handle: string }>;
	searchParams: Promise<{ page?: string | string[] }>;
}) {
	const [{ handle }, query] = await Promise.all([params, searchParams]);
	const page = listPageOf(query.page);
	const list = await loadFollowList("person", handle, "followers", page);
	redirectFromEarlierList(handle, list.key, "followers", page);
	return (
		<FollowListView
			kind="person"
			list={list}
			tab="followers"
			targetKey={handle.toLowerCase()}
		/>
	);
}
