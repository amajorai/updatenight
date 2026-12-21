/**
 * @mentions in posts and replies. A mention is saved in the post's Markdown
 * as a link with its own scheme, the way Ryu keeps them:
 * `[@Display Name](user://handle)`. The words keep the name as it was when the
 * post was written; the handle finds the person.
 */

/** One person in the @ list of the composer. */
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

export interface MentionSuggestions {
	people: MentionPerson[];
	q: string;
}
