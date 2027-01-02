import type { PostThreadResult } from "@updatenight/types";
import { notFound } from "next/navigation";
import { postExcerpt } from "@/src/components/community/thread/thread-model";
import { isNotFoundError } from "@/src/lib/api-error";
import { publicFetch } from "@/src/lib/public-api";
import { renderSiteImage } from "../../og-image";

// Native takumi core can only run on the Node.js runtime.
export const runtime = "nodejs";
// A post can be edited at any time, so its card is always drawn from what
// the API says now, never from a kept answer.
export const revalidate = 0;

const OBJECT_ID = /^[a-f\d]{24}$/i;

async function fetchPost(id: string) {
	if (!OBJECT_ID.test(id)) {
		return null;
	}
	try {
		const result = await publicFetch<PostThreadResult>(
			`/api/community/posts/${id}?limit=1`,
			{ revalidate }
		);
		return result.post;
	} catch (error) {
		if (isNotFoundError(error)) {
			return null;
		}
		throw error;
	}
}

/**
 * The share card of a post or a reply: who wrote it and its first words. An
 * article shows its title and its writer.
 */
export async function GET(
	_req: Request,
	{ params }: { params: Promise<{ id: string }> }
) {
	const { id } = await params;
	const post = await fetchPost(id);
	if (!post || post.gone) {
		notFound();
	}
	if (post.article) {
		return renderSiteImage({
			seed: id,
			subtitle: `An article by ${post.author.name}`,
			title: post.article.title,
		});
	}
	return renderSiteImage({
		seed: id,
		subtitle: postExcerpt(post.body, 140) || `@${post.author.handle}`,
		title: post.author.name,
	});
}
