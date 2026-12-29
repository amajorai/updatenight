import type { PostInsightMetric } from "@updatenight/types";

/** The API path of a post's insights, for its author only. */
export function postInsightsApiPath(id: string): string {
	return `/api/post-insights/${encodeURIComponent(id)}`;
}

/** The API path of one page of who liked a post, for its author only. */
export function postActivityApiPath(id: string, page: number): string {
	return `${postInsightsApiPath(id)}/activity?page=${page}`;
}

/** The numbers of a post's insights: the name of each and what it counts. */
export const POST_METRICS: {
	hint: string;
	key: PostInsightMetric;
	label: string;
}[] = [
	{
		hint: "Opens of this post's page, once per person per day",
		key: "views",
		label: "Views",
	},
	{
		hint: "Different people who opened this post's page",
		key: "viewers",
		label: "Viewers",
	},
	{
		hint: "Opens of your profile from this post",
		key: "profileVisits",
		label: "Profile visits",
	},
	{
		hint: "People who followed you after opening your profile from this post",
		key: "follows",
		label: "Follows",
	},
];

/** The words of the views chart of a post. */
export const POST_CHART = {
	self: "This post",
	start: "Posted",
	typical: "Your typical post",
	typicalHint:
		"Your typical post shows once you have 3 earlier posts from the last 90 days.",
	unit: "views",
};

/** The note under a likers list for the ones without a public profile. */
export function hiddenLikersNote(hidden: number): string | null {
	if (hidden <= 0) {
		return null;
	}
	return hidden === 1
		? "1 like is from someone without a public profile."
		: `${hidden.toLocaleString("en-US")} likes are from people without a public profile.`;
}
