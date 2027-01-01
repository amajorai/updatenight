import { canonicalNewsTopic, tagPath } from "@updatenight/types/tags";
import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { FollowBar } from "@/src/components/follows/follow-bar";
import { TagPageView } from "@/src/components/tags/tag-page-view";
import {
	buildListMetadata,
	listPageNumber,
	type SearchParams,
} from "@/src/lib/seo/metadata";
import { NOT_FOUND_METADATA } from "@/src/lib/site";
import { fetchTagPage, tagCounts, tagFromAddress } from "@/src/lib/tag-page";

interface Props {
	params: Promise<{ tag: string }>;
	searchParams: Promise<SearchParams>;
}

export async function generateMetadata({
	params,
	searchParams,
}: Props): Promise<Metadata> {
	const tag = tagFromAddress((await params).tag);
	const query = await searchParams;
	const data = tag ? await fetchTagPage(tag, listPageNumber(query)) : null;
	if (!data) {
		return NOT_FOUND_METADATA;
	}
	return buildListMetadata(
		{
			description: `${tagCounts(data)} tagged ${tag} on Update Night, newest first.`,
			empty: data.thin,
			path: tagPath(tag),
			title: `Tools and news tagged ${tag}`,
		},
		query
	);
}

/** Everything that carries a tag. Other spellings of it move to this page. */
export default async function TagPage({ params, searchParams }: Props) {
	const address = (await params).tag;
	const tag = tagFromAddress(address);
	if (!tag) {
		notFound();
	}
	if (address !== tag) {
		permanentRedirect(tagPath(tag));
	}
	const data = await fetchTagPage(tag, listPageNumber(await searchParams));
	if (data) {
		return (
			<TagPageView
				data={data}
				follow={
					<FollowBar
						initial={null}
						key={tag}
						kind="tag"
						signedInHint
						targetKey={tag}
					/>
				}
			/>
		);
	}
	// On no tool, but a word of the news: "policy" there is "ai-policy". Not
	// permanent, because a tool may get the tag later.
	const topic = canonicalNewsTopic(tag);
	if (topic !== tag) {
		redirect(tagPath(topic));
	}
	notFound();
}
