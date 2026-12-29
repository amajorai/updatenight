// The fixed words of the newsletter. The HTML templates and the plain text
// version of the sender read them from here, so both say the same thing.

export const DIGEST_COPY = {
	leadKicker: "The big one",
	readStory: "Read the story",
	whyItMatters: "Why it matters",
	allNews: "All the news",
	directory: "The directory",
	trendingTitle: "People are talking about",
	weekly: {
		edition: "Weekly",
		alsoTitle: "Also this week",
		storiesTitle: "This week",
		toolsTitle: "Tools of the week",
		// True of every reader of the weekly: those who joined on the site and
		// those imported from the Substack list, who subscribed there.
		reason: "You get the weekly because you subscribed to Update Night.",
	},
	daily: {
		edition: "Daily",
		storiesTitle: "Today",
		toolsTitle: "New in the directory",
		reason:
			"You get the daily as a member of Update Night. Thank you for keeping it running.",
	},
	forYou: {
		edition: "For You",
		storiesTitle: "Stories for you",
		toolsTitle: "Tools for you",
		reason:
			"You get For You because you turned it on. It is picked from what you save, pick and read on Update Night.",
	},
	upgrade: {
		kicker: "Update Night Daily",
		title: "Get it every evening.",
		body: "Five stories and the new tools of the day, in two minutes. The weekly stays free.",
		button: "Go daily",
	},
	footer: {
		web: "Read on the web",
		preferences: "Change what you get",
		unsubscribe: "Unsubscribe",
	},
} as const;

/** "Sponsored by Acme": the paid slot always says that it is paid for. */
export function sponsoredBy(name: string): string {
	return `Sponsored by ${name}`;
}

export function visitSponsor(name: string): string {
	return `Visit ${name}`;
}
