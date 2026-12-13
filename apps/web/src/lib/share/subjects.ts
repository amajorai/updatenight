import {
	postExcerpt,
	postPath,
} from "@/src/components/community/thread/thread-model";
import { newsItemPath } from "@/src/lib/news";
import type { ShareSubject } from "./captions";

/** Longest piece of a post's text a caption starts from; each network cuts it further. */
const POST_TEXT_MAX = 700;

/** A post or a reply in Share Studio: its words, by its author. */
export function postShareSubject(post: {
	author: { name: string };
	body: string;
	id: string;
}): ShareSubject {
	return {
		byline: post.author.name,
		card: `/og/post/${post.id}`,
		kind: "post",
		path: postPath(post.id),
		text: postExcerpt(post.body, POST_TEXT_MAX),
		title: post.author.name,
	};
}

/** A news story in Share Studio: headline, summary and the outlet it is from. */
export function newsShareSubject(story: {
	_id: string;
	outlet?: { name?: string } | null;
	sourceName: string;
	summary?: string;
	title: string;
}): ShareSubject {
	return {
		byline: story.outlet?.name || story.sourceName,
		card: `/og/news/${story._id}`,
		kind: "news",
		path: newsItemPath(story._id),
		text: story.summary,
		title: story.title,
	};
}
