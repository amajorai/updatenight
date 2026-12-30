import type {
	ArticleRecord,
	CommunityPostRecord,
	PostCheckRecord,
} from "@updatenight/db";
import { AUTO_CHECK_REPORTER } from "@updatenight/db/report-kinds";
import { hidePost } from "../post-visibility.ts";
import { articlePart } from "./ask.ts";
import type { PostCheckStore } from "./job.ts";

/** Most posts read in one run, the newest changes first. */
const READ_LIMIT = 500;

/** Read with its photos' descriptions; a post without photos has none. */
type ReadPost = Pick<
	CommunityPostRecord,
	"_id" | "article" | "body" | "tags" | "updatedAt"
> & {
	attachments?: readonly { alt?: string | null }[] | null;
};

/** The part that is read of each of these articles, by id. */
async function articleParts(ids: string[]): Promise<Map<string, string>> {
	if (ids.length === 0) {
		return new Map();
	}
	const { Article } = await import("@updatenight/db");
	const texts = await Article.find({ _id: { $in: ids } })
		.select("markdown")
		.lean<Pick<ArticleRecord, "_id" | "markdown">[]>();
	return new Map(
		texts.map(({ _id, markdown }) => [_id.toString(), articlePart(markdown)])
	);
}

/** The check's records, posts and reports in the database. */
export const postCheckStore: PostCheckStore = {
	async recentPosts(since) {
		const { CommunityPost } = await import("@updatenight/db");
		// A post of a member with a private profile is read once it goes public.
		const posts = await CommunityPost.find({
			deletedAt: null,
			ownerPublic: true,
			status: "published",
			updatedAt: { $gte: since },
		})
			.sort({ updatedAt: -1 })
			.limit(READ_LIMIT)
			.select("article attachments body tags updatedAt")
			.lean<ReadPost[]>();
		// The body of an article's post has its title and first words only.
		const articles = await articleParts(
			posts.filter((post) => post.article).map((post) => post._id.toString())
		);
		return posts.map((post) => ({
			alts: (post.attachments ?? []).map((photo) => photo.alt ?? ""),
			article: articles.get(post._id.toString()),
			body: post.body ?? "",
			changedAt: post.updatedAt,
			id: post._id.toString(),
			tags: [...(post.tags ?? [])],
		}));
	},

	async checksOf(ids) {
		const { PostCheck } = await import("@updatenight/db");
		const checks = await PostCheck.find({ postId: { $in: ids } })
			.select("postId result textHash tries")
			.lean<
				Pick<PostCheckRecord, "postId" | "result" | "textHash" | "tries">[]
			>();
		return checks.map(({ postId, result, textHash, tries }) => ({
			postId,
			result,
			textHash,
			tries: tries ?? 0,
		}));
	},

	async save({ postId, ...check }) {
		const { PostCheck } = await import("@updatenight/db");
		await PostCheck.updateOne({ postId }, { $set: check }, { upsert: true });
	},

	async hold(post, verdict) {
		const { Report } = await import("@updatenight/db");
		const target = {
			reporterId: AUTO_CHECK_REPORTER,
			targetId: post.id,
			targetType: "post",
		};
		// The report first: a post is never hidden without a row in the review.
		await Report.updateOne(
			target,
			{
				$set: {
					note: verdict.why || "Held by the automatic check.",
					postId: post.id,
					reason: verdict.reason,
					status: "open",
				},
				$unset: { resolvedAt: "", resolvedBy: "" },
			},
			{ upsert: true }
		);
		const same =
			!post.article ||
			(await articleParts([post.id])).get(post.id) === post.article;
		if (
			same &&
			(await hidePost(post.id, { body: post.body, deletedAt: null }))
		) {
			return true;
		}
		await Report.updateOne(target, {
			$set: { resolvedAt: new Date(), status: "dismissed" },
		});
		return false;
	},
};
