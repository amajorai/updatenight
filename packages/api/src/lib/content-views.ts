import { entryIdSchema, recordViewOf, viewIncrement } from "./public-writes.ts";

export type ContentViewKind = "post" | "news";

// What an open of a post or story page came to: counted (or already counted
// this hour), the author's own open, or nothing that may be counted.
export type ContentViewResult = "counted" | "own" | "unavailable";

let dedupIndex: Promise<unknown> | undefined;
async function ensureDedupIndex() {
	const { ContentView } = await import("@updatenight/db");
	dedupIndex ??= ContentView.collection
		.createIndex(
			{ dedupKey: 1 },
			{
				unique: true,
				partialFilterExpression: { dedupKey: { $type: "string" } },
			}
		)
		.catch((error: unknown) => {
			dedupIndex = undefined;
			throw error;
		});
	await dedupIndex;
}

// The filter of a post that people can open: published, not deleted, and a
// reply or a post of a public owner (as canOpen of community-threads.ts).
const openPost = (id: string) => ({
	_id: id,
	status: "published",
	deletedAt: null,
	$or: [{ type: "reply" }, { ownerPublic: true }],
});

async function postAuthor(id: string) {
	const { CommunityPost } = await import("@updatenight/db");
	const post = (await CommunityPost.findOne(openPost(id))
		.select("authorId")
		.lean()) as { authorId?: string } | null;
	return post ? (post.authorId ?? "") : null;
}

// Counts one open of a community post or news story page, by the same rules
// as entries (recordPublicView). An author's open of their own post is not
// counted.
export async function recordContentView(
	kind: ContentViewKind,
	targetId: string,
	identity: string,
	userId?: string | null
): Promise<ContentViewResult> {
	entryIdSchema.parse(targetId);
	const { CommunityPost, ContentView, News } = await import(
		"@updatenight/db"
	);
	if (kind === "post") {
		const author = await postAuthor(targetId);
		if (author === null) {
			return "unavailable";
		}
		if (userId && author === userId) {
			return "own";
		}
	}
	await ensureDedupIndex();
	const story = { _id: targetId, status: "published" };
	const exists = () =>
		kind === "post"
			? CommunityPost.exists(openPost(targetId))
			: News.exists(story);
	const add = (unique: boolean) =>
		kind === "post"
			? CommunityPost.updateOne(openPost(targetId), viewIncrement(unique))
			: News.updateOne(story, viewIncrement(unique));
	const counted = await recordViewOf(
		{
			key: `${kind}:${targetId.toLowerCase()}`,
			countable: async () => Boolean(await exists()),
			seen: async (dedupKey) =>
				Boolean(await ContentView.exists({ dedupKey })),
			store: (dedupKey) =>
				ContentView.create({
					kind,
					targetId,
					userId: userId ?? null,
					ipHash: identity,
					dedupKey,
				}),
			count: add,
		},
		identity
	);
	return counted ? "counted" : "unavailable";
}
