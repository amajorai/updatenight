/** The longest article text, in characters of Markdown. */
export const ARTICLE_MAX_LENGTH = 50_000;
/** The longest title of an article. */
export const ARTICLE_TITLE_MAX_LENGTH = 120;
/** At most this many article drafts are kept per account. */
export const ARTICLE_DRAFT_MAX_COUNT = 50;

/**
 * What the feed shows of an article: a post that starts a thread carries it
 * instead of its own text. The full text is on the article's page.
 */
export interface ArticleCard {
	/** An https image link; null for an article without a cover. */
	cover: string | null;
	/** When the text was last changed after it was published. */
	editedAt?: string;
	/** The first words of the text, without styling. */
	excerpt: string;
	readingMinutes: number;
	title: string;
}

/** What its writer types: the same for a draft and a published article. */
export interface ArticleContent {
	/** Whether people can react to it; left out means they can. */
	allowReactions?: boolean;
	cover: string | null;
	markdown: string;
	title: string;
}

/** A saved article draft, which only its writer can read. */
export interface ArticleDraft extends ArticleContent {
	/** The id of the article, and of its post once it is published. */
	id: string;
	/** The article is out: the draft holds changes that are not. */
	published: boolean;
	savedAt: string;
}

/** An article draft in the list of drafts, without its text. */
export type ArticleDraftSummary = Pick<
	ArticleDraft,
	"id" | "published" | "savedAt" | "title"
>;

/** What the editor opens with. `savedAt` is null when no draft is kept. */
export type ArticleForEditing = Omit<ArticleDraft, "savedAt"> & {
	savedAt: string | null;
	/**
	 * Which text this is: a save or a publish names the one it started from, so
	 * an old page never writes over a newer text. Older servers leave it out.
	 */
	version?: string;
};

/** The answer to a save or a publish that started from an older text. */
export interface ArticleNewerAnswer {
	error: string;
	newer: ArticleForEditing;
}
