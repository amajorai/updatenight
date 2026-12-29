import { z } from "zod";
import {
	relayPostsToSources,
	type TelegramRelayPost,
} from "../bulk/telegram-source.ts";
import {
	type CandidateUrls,
	messageCandidates,
	type UrlCheck,
} from "./candidates.ts";
import { linkField, parseSkillInput, SkillInputError } from "./input.ts";

/** https://t.me/<channel>/<post>, or https://t.me/c/<number>/<post> */
const POST_LINK_RE =
	/^https:\/\/(?:www\.)?(?:t|telegram)\.me\/(?:s\/)?(c\/\d+|[a-z]\w{3,31})\/(?:\d+\/)?(\d+)\/?(?:[?#].*)?$/i;
const NEEDED_LINK =
	"a link to a Telegram post, such as https://t.me/channel/123";
const CHANNEL_PROBLEM =
	"channel must be the name the Telegram relay gives the channel.";

const telegramLinkInput = z.object({
	channel: z
		.string({ error: CHANNEL_PROBLEM })
		.trim()
		.min(1, CHANNEL_PROBLEM)
		.max(100, CHANNEL_PROBLEM)
		.optional(),
	url: linkField(NEEDED_LINK),
});

export type TelegramLinkInput = z.infer<typeof telegramLinkInput>;

export interface TelegramLinkDeps {
	checkUrl?: UrlCheck;
	fetchPosts?: () => Promise<TelegramRelayPost[]>;
}

async function fetchRelayPosts(): Promise<TelegramRelayPost[]> {
	const { fetchTelegramPosts } = await import("../adapters/telegram.ts");
	return fetchTelegramPosts();
}

/**
 * The telegram-link skill: one post link in, the links it shares out. The
 * relay names channels its own way ("news"), so a link whose channel has
 * another name needs `channel`. Post numbers repeat in every channel, so a
 * post is never picked by its number alone.
 */
export async function runTelegramLinkSkill(
	input: TelegramLinkInput,
	deps: TelegramLinkDeps = {}
): Promise<CandidateUrls> {
	const { channel, url } = parseSkillInput(telegramLinkInput, input);
	const [, linkChannel, postId] = POST_LINK_RE.exec(url) ?? [];
	if (!(linkChannel && postId)) {
		throw new SkillInputError(`url must be ${NEEDED_LINK}.`);
	}
	const wanted = channel ?? linkChannel;
	const posts = relayPostsToSources(
		await (deps.fetchPosts ?? fetchRelayPosts)()
	);
	const inChannel = posts.filter(
		(post) => post.channelName.toLowerCase() === wanted.toLowerCase()
	);
	if (inChannel.length === 0) {
		const names = [...new Set(posts.map((post) => post.channelName))];
		throw new SkillInputError(
			names.length > 0
				? `The Telegram relay has no posts of a channel named "${wanted}". Give channel as one of: ${names.join(", ")}.`
				: "The Telegram relay has no posts."
		);
	}
	const post = inChannel.filter((candidate) => candidate.id === postId);
	if (post.length === 0) {
		throw new Error(
			`Post ${postId} of "${wanted}" is not in the Telegram relay. It may be too old, or not a post of this channel.`
		);
	}
	return messageCandidates(post, deps.checkUrl);
}
