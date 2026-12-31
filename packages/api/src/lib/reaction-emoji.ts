import { LIKE_EMOJI } from "@updatenight/types/reactions";
import { z } from "zod";

/** The most characters of one emoji, such as a family with skin tones. */
const MAX_EMOJI_LENGTH = 40;

// Exactly one emoji of the standard set, in its full form. The flag that knows
// the set is newer than the language level of this package, so no literal.
const SETS = "v";
const ONE_EMOJI = new RegExp("^\\p{RGI_Emoji}$", SETS);

export function isEmoji(value: string): boolean {
	return value.length <= MAX_EMOJI_LENGTH && ONE_EMOJI.test(value);
}

/** What the reaction route takes: the state the person wants. */
export const reactionInputSchema = z.object({
	emoji: z
		.string()
		.refine((value) => value !== LIKE_EMOJI, "A heart is a like.")
		.refine(isEmoji, "Use one emoji."),
	on: z.boolean(),
});

export const allowReactionsSchema = z.object({ allow: z.boolean() });

export type ReactionInput = z.infer<typeof reactionInputSchema>;
