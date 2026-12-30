export type Role = "admin" | "editor" | "user";

export type Tier = "free" | "pro" | "studio" | "team" | "lifetime";

export interface User {
	_id: string;
	apiKey?: string;
	createdAt: Date;
	email: string;
	image?: string;
	name?: string;
	role: Role;
	tier: Tier;
	updatedAt: Date;
}

/**
 * One person in the @ list of the composer. Everything here is on their
 * public profile already.
 *
 * A mention is saved in a post's Markdown as a link with its own scheme,
 * `[@Display Name](user://handle)`: the words keep the name as it was when
 * the post was written, and the handle finds the person.
 */
export interface MentionPerson {
	accountType: "builder" | "employer";
	displayName: string;
	/** The viewer follows them. */
	followed: boolean;
	handle: string;
	/** Who they are in a few words: the headline, else the start of the bio. */
	hint: string;
	image: string | null;
}

/** People for what was typed after an @, best matches first. */
export interface MentionSuggestions {
	people: MentionPerson[];
	q: string;
}
