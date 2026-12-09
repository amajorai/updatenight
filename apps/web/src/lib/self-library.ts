/**
 * The self library: what a person told Update Night they love (the picks of
 * the onboarding) and what they said about single cards (not interested,
 * more like this). The API keeps it on the account; until the API has those
 * routes, or for a visitor, this browser keeps it, so the whole flow works
 * either way. The routes are in apps/web/docs/self-library-contract.md.
 */

/** What a tile of the onboarding can be. */
export type PickKind =
	| "tool"
	| "mcp"
	| "skill"
	| "component-library"
	| "outlet";

/** The steps of the onboarding, in order. */
export const ONBOARDING_STEPS = ["tools", "build", "news"] as const;
export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

/** A real catalog entry or news source offered as a tile. */
export interface OnboardingCandidate {
	categories: string[];
	/** Where the name links: the entry or publisher page. */
	href: string;
	/** The `_id` of the entry, or of the publisher for a news source. */
	id: string;
	kind: PickKind;
	/** The logo of the maker or source. Tiles without one are not offered. */
	logo: string;
	name: string;
	slug: string;
	tagline?: string;
}

/** A loved candidate, with when it was loved. */
export interface SelfLibraryPick extends OnboardingCandidate {
	pickedAt: string;
}

/** What a card is, for the two card actions. */
export interface CardFeedbackTarget {
	/** For an entry: its categories, which For you leans towards or away from. */
	categories?: string[];
	id: string;
	/** For an entry: its catalog kind. */
	kind?: string;
	/** The name the confirmation says: a tool name, an outlet, a person. */
	name: string;
	/** For a news story: the publisher it comes from. */
	outletSlug?: string;
	type: "entry" | "news" | "post";
}

export type CardFeedbackAction = "not-interested" | "more-like-this";

/** Where on the site the card was when the person acted. */
export type CardFeedbackSurface = "feed" | "for-you" | "directory";

export interface CardFeedbackRecord {
	action: CardFeedbackAction;
	at: string;
	/** The id the API gave the signal, used to undo it there. */
	serverId?: string;
	target: CardFeedbackTarget;
}

export interface SelfLibraryState {
	/** When the onboarding was finished or skipped to the end. */
	completedAt: string | null;
	/** Candidates taken out of the grid with the remove control. */
	dropped: string[];
	/** Card signals, by `feedbackKey`. */
	feedback: Record<string, CardFeedbackRecord>;
	picks: SelfLibraryPick[];
	skipped: OnboardingStepId[];
}

/** The routes of the API (see the contract). */
export const SELF_LIBRARY_API = {
	candidates: "/api/onboarding/candidates",
	feedback: "/api/me/feedback",
	forYou: "/api/feed/for-you",
	picks: "/api/me/picks",
} as const;

/** The onboarding page, and where it ends: the For you tab of the feed. */
export const ONBOARDING_PATH = "/onboarding";
export const FOR_YOU_PATH = "/?sort=trending";

export const STORAGE_KEY = "un_self_library_v1";

export const EMPTY_SELF_LIBRARY: SelfLibraryState = {
	completedAt: null,
	dropped: [],
	feedback: {},
	picks: [],
	skipped: [],
};

/** The one key of a candidate across kinds: an entry and a publisher may share no ids, but say so. */
export function candidateKey(
	candidate: Pick<OnboardingCandidate, "id" | "kind">
) {
	return `${candidate.kind === "outlet" ? "outlet" : "entry"}:${candidate.id}`;
}

export function feedbackKey(target: Pick<CardFeedbackTarget, "id" | "type">) {
	return `${target.type}:${target.id}`;
}

/** What each kind is called on a tile, short. */
export const PICK_KIND_LABEL: Record<PickKind, string> = {
	"component-library": "Components",
	mcp: "MCP server",
	outlet: "News",
	skill: "Skill",
	tool: "Tool",
};

/** What each step asks, and which kinds its grid holds. */
export const STEP_COPY: Record<
	OnboardingStepId,
	{ kinds: PickKind[]; lead: string; title: string }
> = {
	tools: {
		kinds: ["tool", "mcp"],
		lead: "Tap the ones you use or want to try. For you follows them.",
		title: "Which tools do you love?",
	},
	build: {
		kinds: ["skill", "component-library"],
		lead: "Agent skills and component libraries you build with.",
		title: "What do you build with?",
	},
	news: {
		kinds: ["outlet"],
		lead: "Their stories go to the top of For you.",
		title: "Where do you read the news?",
	},
};

/** Parses what this browser kept, or the empty library for anything else. */
export function parseSelfLibrary(raw: string | null): SelfLibraryState {
	if (!raw) {
		return EMPTY_SELF_LIBRARY;
	}
	try {
		const value = JSON.parse(raw) as Partial<SelfLibraryState>;
		return {
			completedAt:
				typeof value.completedAt === "string" ? value.completedAt : null,
			dropped: Array.isArray(value.dropped) ? value.dropped : [],
			feedback:
				value.feedback && typeof value.feedback === "object"
					? value.feedback
					: {},
			picks: Array.isArray(value.picks) ? value.picks : [],
			skipped: Array.isArray(value.skipped) ? value.skipped : [],
		};
	} catch {
		return EMPTY_SELF_LIBRARY;
	}
}

/** The categories For you leans towards: the picks', then "more like this". */
export function seedCategories(state: SelfLibraryState): string[] {
	const counts = new Map<string, number>();
	const add = (names: string[] | undefined, weight: number) => {
		for (const name of names ?? []) {
			counts.set(name, (counts.get(name) ?? 0) + weight);
		}
	};
	for (const pick of state.picks) {
		add(pick.categories, 1);
	}
	for (const record of Object.values(state.feedback)) {
		if (record.action === "more-like-this") {
			add(record.target.categories, 2);
		}
	}
	return [...counts.entries()]
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
		.map(([name]) => name);
}

/** Ids the person said no to, by card type. */
export function hiddenIds(state: SelfLibraryState): Set<string> {
	const ids = new Set<string>();
	for (const [key, record] of Object.entries(state.feedback)) {
		if (record.action === "not-interested") {
			ids.add(key);
		}
	}
	return ids;
}
