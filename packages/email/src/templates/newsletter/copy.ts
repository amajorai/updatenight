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
		reason: "You get the weekly because you signed up at updatenight.com.",
	},
	daily: {
		edition: "Daily",
		storiesTitle: "Today",
		toolsTitle: "New in the directory",
		reason:
			"You get the daily as a member of Update Night. Thank you for keeping it running.",
	},
	forYou: {
		title: "Picked for you",
		basis: "From what you save and read on Update Night.",
		change: "Change topics",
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
