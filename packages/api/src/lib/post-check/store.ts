import type {
	ArticleRecord,
	CommunityPostRecord,
	PostCheckRecord,
	PostRevisionRecord,
} from "@updatenight/db";
import { AUTO_CHECK_REPORTER } from "@updatenight/db/report-kinds";
import { readableVersions } from "../post-history/post-history.ts";
import { atVersion } from "../post-history/post-revisions.ts";
import { hidePost } from "../post-visibility.ts";
import { articlePart, type CheckedText } from "./ask.ts";
import { type PostCheckStore, textHash } from "./job.ts";
import { wordsChangedAt } from "./words-changed.ts";

/** Most posts read in one run, the newest changes first. */
const READ_LIMIT = 500;

/** Read with its photos' descriptions; a post without photos has none. */
interface ReadText {
	attachments?: readonly { alt?: string | null }[] | null;
	body: string;
	tags: string[];
}
type ReadPost = Pick<
	CommunityPostRecord,
	"_id" | "article" | "createdAt" | "edit"
> &
	ReadText;

const textOf = ({ attachments, body, tags }: ReadText): CheckedText => ({
	alts: (attachments ?? []).map((photo) => photo.alt ?? ""),
	body: body ?? "",
	tags: [...(tags ?? [])],
});

/** What edited posts said before, as far as everybody can read it, by post. */
async function earlierTexts(posts: readonly ReadPost[]) {
	const readable = posts.flatMap((post) => readableVersions(post) ?? []);
	const texts = new Map<string, CheckedText[]>();
	if (readable.length === 0) {
		return texts;
	}
	const { PostRevision } = await import("@updatenight/db");
	const rows = await PostRevision.find({ $or: readable })
		.sort({ postId: 1, version: 1 })
		.select("attachments body postId tags")
		.lean<(Pick<PostRevisionRecord, "postId"> & ReadText)[]>();
	for (const row of rows) {
		texts.set(row.postId, [...(texts.get(row.postId) ?? []), textOf(row)]);
	}
	return texts;
}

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

/**
 * Hides the post while it still says all that the model read: its text, its
 * tags, the descriptions of its photos and its article.
 */
async function hideAsRead({ id, ...read }: CheckedText & { id: string }) {
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findById(id)
		.select("article attachments body edit tags")
		.lean<ReadPost | null>();
	if (!post) {
		return false;
	}
	const article = post.article ? (await articleParts([id])).get(id) : undefined;
	const earlier = read.earlier;
	if (textHash({ ...textOf(post), article, earlier }) !== textHash(read)) {
		return false;
	}
	return await hidePost(id, {
		...atVersion(post),
		body: post.body,
		deletedAt: null,
	});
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
			.select("article attachments body createdAt edit tags")
			.lean<ReadPost[]>();
		// The body of an article's post has its title and first words only.
		const [articles, earlier] = await Promise.all([
			articleParts(
				posts.filter((post) => post.article).map((post) => post._id.toString())
			),
			earlierTexts(posts),
		]);
		return posts.map((post) => {
			const id = post._id.toString();
			return {
				...textOf(post),
				article: articles.get(id),
				changedAt: wordsChangedAt(post),
				earlier: earlier.get(id) ?? [],
				id,
			};
		});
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
		if (await hideAsRead(post)) {
			return true;
		}
		await Report.updateOne(target, {
			$set: { resolvedAt: new Date(), status: "dismissed" },
		});
		return false;
	},
};
