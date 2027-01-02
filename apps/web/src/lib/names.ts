/**
 * The one name of each place a person can go. The rail, the Browse sheet,
 * the footer, the account menu, the tab title and the page heading all say
 * the same words, so a place never goes by two names. The tests
 * (names.test.ts) hold the nav, the footer and the menu to this list.
 */
export const PLACE_NAMES = {
	"/account": "Account",
	"/account/referrals": "Invite friends",
	"/account/requests": "Your requests",
	"/ai": "AI chat",
	"/brand": "Brand kit",
	"/deals": "Deals",
	"/directory": "Directory",
	"/events": "Challenges",
	"/insights": "Insights",
	"/jobs": "Jobs",
	"/launches": "Launches",
	"/leaderboard": "Leaderboard",
	"/library": "Saved",
	"/map": "World map",
	"/messages": "Messages",
	"/news": "News",
	"/portfolio": "Your portfolio",
	"/pricing": "Pricing",
	"/profile": "Profile",
	"/projects": "Projects",
	"/publishers": "Publishers",
	"/security": "Security incidents",
	"/settings/organizations": "Your publishers",
	"/stacks": "Stacks",
	"/stacks/yours": "Your stack",
	"/talent": "People",
} as const;

export type NamedPlace = keyof typeof PLACE_NAMES;

/** The name of a place, by its address. */
export function placeName(href: NamedPlace): string {
	return PLACE_NAMES[href];
}

/** The name of a place, or undefined for an address that has none here. */
export function nameOf(href: string): string | undefined {
	return (PLACE_NAMES as Record<string, string>)[href];
}

/** The settings page of one publisher team (/org/<slug>). */
export const PUBLISHER_SETTINGS_NAME = "Publisher settings";
