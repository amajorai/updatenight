import { apiPost } from "./api";

export interface LikeState {
	likeCount: number;
	liked: boolean;
}

/** The likes on their way, by path: what is wanted, and what is saved. */
const onTheWay = new Map<string, { saved: LikeState; wanted: boolean }>();

async function send(path: string): Promise<void> {
	const like = onTheWay.get(path);
	if (!like) {
		return;
	}
	const { wanted } = like;
	like.saved = await apiPost<LikeState>(path, { liked: wanted });
	if (like.wanted !== wanted) {
		await send(path);
	}
}

/**
 * Saves a press of a heart: `liked` is what the person wants, not "the other
 * way round", so a request that arrives twice does no harm. One request at a
 * time for each heart: presses while one is on its way wait, and only the
 * last of them is sent. `show` gets what the server holds in the end, also
 * when a request failed, and the error is thrown to whoever pressed first.
 */
export async function sendLike(
	path: string,
	before: LikeState,
	liked: boolean,
	show: (saved: LikeState) => void
): Promise<void> {
	const open = onTheWay.get(path);
	if (open) {
		open.wanted = liked;
		return;
	}
	const like = { saved: before, wanted: liked };
	onTheWay.set(path, like);
	try {
		await send(path);
	} finally {
		onTheWay.delete(path);
		show(like.saved);
	}
}

/**
 * The vote to show: the one made in this tab, as long as the page is the one
 * from before it, which Back replays. A newer page knows better.
 */
export function voteShown(
	page: LikeState,
	made: { from: LikeState; vote: LikeState } | undefined
): LikeState {
	return made?.from.liked === page.liked &&
		made.from.likeCount === page.likeCount
		? made.vote
		: page;
}

/** What the heart shows right after the press, before any answer. */
export function pressedLike({ liked, likeCount }: LikeState): LikeState {
	return {
		liked: !liked,
		likeCount: Math.max(0, likeCount + (liked ? -1 : 1)),
	};
}
