import { LIKE_EMOJI, type PostReaction } from "@updatenight/types/reactions";

/** Asks for the picture form of an emoji; some keyboards leave it out. */
const PICTURE_FORM = "\uFE0F";
const TONES = /[\u{1F3FB}-\u{1F3FF}]/gu;

/** An emoji without what only changes its look, to compare it with another. */
export function bareEmoji(emoji: string): string {
	return emoji.replace(TONES, "").replaceAll(PICTURE_FORM, "");
}

/** Whether an emoji is the heart, which is the like and never a reaction. */
export function isLikeEmoji(emoji: string): boolean {
	return bareEmoji(emoji) === bareEmoji(LIKE_EMOJI);
}

/** Whether the person has this reaction on the post. */
export function hasReaction(
	reactions: readonly PostReaction[],
	emoji: string,
): boolean {
	return reactions.some((one) => one.mine && one.emoji === emoji);
}

/** The reactions with the person's own one added or taken back. */
export function withReaction(
	reactions: readonly PostReaction[],
	emoji: string,
	on: boolean,
): PostReaction[] {
	if (hasReaction(reactions, emoji) === on) {
		return [...reactions];
	}
	if (!reactions.some((one) => one.emoji === emoji)) {
		return [...reactions, { count: 1, emoji, mine: true }];
	}
	return reactions
		.map((one) =>
			one.emoji === emoji
				? { ...one, count: one.count + (on ? 1 : -1), mine: on }
				: one,
		)
		.filter((one) => one.count > 0);
}

/** A chip in words, for screen readers. */
export function chipWords({
	count,
	emoji,
}: Pick<PostReaction, "count" | "emoji">): string {
	return `${emoji}, ${count} ${count === 1 ? "reaction" : "reactions"}`;
}

/** The people under a reaction who are not named; empty when there are none. */
export function othersWords(others: number, named: number): string {
	if (others <= 0) {
		return "";
	}
	if (named === 0) {
		return others === 1 ? "1 person" : `${others} people`;
	}
	return others === 1 ? "And 1 other" : `And ${others} others`;
}

/**
 * Sends the reactions of one post one after the other, so that an old answer
 * never hides a newer tap. What the person wants shows at once; a refused one
 * goes back to what the server last said.
 */
export function createReactionSender({
	send,
	show,
}: {
	send: (emoji: string, on: boolean) => Promise<PostReaction[]>;
	show: (reactions: PostReaction[]) => void;
}) {
	const wanted = new Map<
		string,
		{ fail: (error: unknown) => void; on: boolean }
	>();
	let saved: readonly PostReaction[] = [];
	let sending = false;

	const showWanted = () => {
		let reactions = [...saved];
		for (const [emoji, { on }] of wanted) {
			reactions = withReaction(reactions, emoji, on);
		}
		show(reactions);
	};

	const sendNext = async (): Promise<void> => {
		const [next] = wanted;
		if (!next) {
			sending = false;
			return;
		}
		const [emoji, want] = next;
		try {
			saved = await send(emoji, want.on);
			// Tapped again while it was on its way: that one goes out next.
			if (wanted.get(emoji)?.on === want.on) {
				wanted.delete(emoji);
			}
		} catch (error) {
			wanted.delete(emoji);
			want.fail(error);
		}
		showWanted();
		return sendNext();
	};

	/** `now` is what the post shows; `fail` hears why it was refused. */
	return async (
		now: readonly PostReaction[],
		emoji: string,
		on: boolean,
		fail: (error: unknown) => void,
	): Promise<void> => {
		if (!sending) {
			saved = now;
		}
		wanted.set(emoji, { fail, on });
		showWanted();
		if (!sending) {
			sending = true;
			await sendNext();
		}
	};
}
