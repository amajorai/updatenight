// The mocked emoji reactions of the native workflow tests: posts that have
// them, and the three API routes behind them.

export const reactionPost = {
	author: { handle: "ada", name: "Ada Builder" },
	body: "The new index is twice as fast.",
	createdAt: new Date().toISOString(),
	id: "post-reactions-1",
	likeCount: 3,
	liked: false,
	reactions: [{ count: 2, emoji: "🔥", mine: false }],
	replyCount: 0,
	replyToId: null,
	rootId: null,
	tags: [],
	target: null,
	type: "update",
};

/** A post of the person who is signed in. */
export const ownPost = {
	...reactionPost,
	author: { handle: "native-builder", name: "Native Test Builder" },
	body: "My first post from the phone.",
	id: "post-own-1",
};

const ROUTE =
	/^\/api\/community\/(?:feed|posts)\/([^/]+)\/(reactions|allow-reactions)$/;

function reacted(reactions, { emoji, on }) {
	const known = reactions.some((one) => one.emoji === emoji);
	const all = known ? reactions : [...reactions, { count: 0, emoji, mine: false }];
	return all
		.map((one) =>
			one.emoji === emoji && one.mine !== on
				? { ...one, count: one.count + (on ? 1 : -1), mine: on }
				: one,
		)
		.filter((one) => one.count > 0);
}

/** What the API answers on a route of reactions; null on any other route. */
export function reactionAnswer(fixture, method, pathname, payload) {
	const match = pathname.match(ROUTE);
	if (!match) {
		return null;
	}
	const [, id, route] = match;
	const post = fixture.posts.find((one) => one.id === id);
	if (!post) {
		return { body: { error: "Post not found." }, status: 404 };
	}
	const save = (next) => {
		fixture.posts = fixture.posts.map((one) => (one === post ? next : one));
	};
	if (route === "reactions" && method === "GET") {
		const reactions = post.reactions.map(({ count, emoji }) => ({
			count,
			emoji,
			others: count - 1,
			people: [{ handle: "lin", image: null, name: "Lin Reviewer" }],
		}));
		return { body: { reactions }, status: 200 };
	}
	if (!fixture.session) {
		return { body: { error: "Unauthorized" }, status: 401 };
	}
	if (route === "reactions") {
		const reactions = reacted(post.reactions, payload);
		save({ ...post, reactions });
		return { body: { reactions }, status: 200 };
	}
	fixture.hiddenReactions ??= new Map();
	if (payload.allow) {
		const reactions = fixture.hiddenReactions.get(id) ?? [];
		save({ ...post, reactions });
		return { body: { allow: true, reactions }, status: 200 };
	}
	const { reactions, ...rest } = post;
	fixture.hiddenReactions.set(id, reactions);
	save(rest);
	return { body: { allow: false }, status: 200 };
}
