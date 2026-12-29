import type { PostingStreak } from "@updatenight/types";
import { StreakBadge } from "@/src/components/streaks/streak-fire";
import { postingStreakText } from "@/src/lib/posting-streak";

/**
 * Days in a row with a post, with the usage card's streak fire. The space
 * above is for the flame, which rises over the badge. Nothing for no streak.
 */
export function PersonStreak({
	own,
	streak,
}: {
	own: boolean;
	streak?: PostingStreak;
}) {
	const text = postingStreakText(streak, own);
	if (!(streak && text)) {
		return null;
	}
	return (
		<div className="mt-10 flex items-center gap-4">
			<StreakBadge days={streak.current} />
			<div className="min-w-0">
				<p className="flex flex-wrap items-baseline gap-x-2.5 text-[15px] text-foreground">
					{text.title}
					<span className="text-[13px] text-foreground/50">{text.longest}</span>
				</p>
				{text.hint && (
					<p className="mt-0.5 text-[13px] text-foreground/50">{text.hint}</p>
				)}
			</div>
		</div>
	);
}
