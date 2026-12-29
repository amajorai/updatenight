import type { PostingStreak } from "@updatenight/types";
import { formatDays } from "./usage";

export interface PostingStreakText {
	/** For the owner only: how the streak goes on, null for a visitor. */
	hint: string | null;
	longest: string;
	title: string;
}

/** What a profile says about a posting streak, or null when there is none. */
export function postingStreakText(
	streak: PostingStreak | undefined,
	own: boolean
): PostingStreakText | null {
	if (!(streak && streak.current > 0)) {
		return null;
	}
	const next = streak.postedToday
		? "You posted today."
		: "Post today to keep it.";
	return {
		hint: own ? `${next} Days end at midnight UTC.` : null,
		longest: `Longest: ${formatDays(streak.longest)}`,
		title: `${streak.current}-day posting streak`,
	};
}
