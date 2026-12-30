import { buildShareUrl, type SharePageKind } from "./links";
import { clampText, cleanShareLine } from "./text";

/** The networks Share Studio writes a caption for, in the order of its tabs. */
export const CAPTION_NETWORKS = [
	"x",
	"linkedin",
	"threads",
	"bluesky",
	"plain",
] as const;

export type CaptionNetwork = (typeof CAPTION_NETWORKS)[number];

export const CAPTION_LABELS: Record<CaptionNetwork, string> = {
	x: "X",
	linkedin: "LinkedIn",
	threads: "Threads",
	bluesky: "Bluesky",
	plain: "Plain",
};

/** Most characters one post takes on each network. Plain text has no cap. */
export const CAPTION_LIMITS: Record<CaptionNetwork, number | null> = {
	x: 280,
	linkedin: 3000,
	threads: 500,
	bluesky: 300,
	plain: null,
};

/** X counts every link as 23 characters, however long it is. */
export const X_LINK_LENGTH = 23;

/** The longest body each caption gets, even where the network takes more. */
const BODY_MAX: Record<CaptionNetwork, number> = {
	x: 280,
	linkedin: 700,
	threads: 500,
	bluesky: 300,
	plain: 500,
};

/** A body shorter than this after cutting reads as noise, so it is left out. */
const MIN_BODY = 40;

const LINK = /https?:\/\/\S+/g;
/** One emoji, also one made of several, such as a family or a flag. */
const EMOJI =
	/\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*/gu;
/**
 * The letters X counts once: Latin, Greek, Cyrillic, Arabic and others, and
 * common marks. All others, such as Chinese and Japanese, count twice.
 */
const X_SINGLE = [
	[0, 4351],
	[8192, 8205],
	[8208, 8223],
	[8242, 8247],
] as const;

/**
 * What is shared, in plain data from the item itself. Every word of a
 * caption comes from these fields; nothing is made up.
 */
export interface ShareSubject {
	/** Who: a post's author, a story's outlet, the maker of a tool or project. */
	byline?: string;
	/** The share card image on this site, such as `/og/news/<id>`. */
	card: string;
	kind: SharePageKind;
	/** The page on this site, such as `/news/<id>`. */
	path: string;
	/** The words: a post's text, a story's summary, a tagline or a bio. */
	text?: string;
	/** The headline: a story's title, an entry's name, a person's name. */
	title: string;
}

/** The address a caption links to, with its own `utm_source`. */
export function captionUrl(
	subject: Pick<ShareSubject, "kind" | "path">,
	network: CaptionNetwork,
	ref?: string | null
): string {
	return buildShareUrl(subject.path, {
		source: network === "plain" ? "copy" : network,
		campaign: subject.kind,
		ref,
	});
}

function xWeight(letter: string): number {
	const code = letter.codePointAt(0) ?? 0;
	return X_SINGLE.some(([from, to]) => code >= from && code <= to) ? 1 : 2;
}

/**
 * How long a caption is as the network counts it: on X a link counts 23 and
 * an emoji or a Chinese letter 2, elsewhere an emoji counts once, not as two
 * UTF-16 halves.
 */
export function captionLength(network: CaptionNetwork, text: string): number {
	if (network !== "x") {
		return [...text].length;
	}
	const counted = text
		.replace(LINK, "x".repeat(X_LINK_LENGTH))
		.replace(EMOJI, "xx");
	return [...counted].reduce((sum, letter) => sum + xWeight(letter), 0);
}

/** The text cut to `room`, counted the way the network counts. */
function clampFor(network: CaptionNetwork, text: string, room: number): string {
	let max = room;
	let cut = clampText(text, max);
	let over = captionLength(network, cut) - room;
	while (over > 0 && max > 1) {
		max = Math.max(1, max - Math.ceil(over / 2));
		cut = clampText(text, max);
		over = captionLength(network, cut) - room;
	}
	return cut;
}

/** The parts of a caption: the first line, the body that may be cut, the close. */
interface CaptionParts {
	body?: string;
	close: string;
	lead?: string;
	/** Put the body in quotes: the words are someone's post. */
	quote?: boolean;
}

const ENTRY_KINDS = new Set<SharePageKind>([
	"tool",
	"skill",
	"mcp",
	"library",
	"component",
]);

function partsOf(subject: ShareSubject): CaptionParts {
	const title = cleanShareLine(subject.title);
	const byline = cleanShareLine(subject.byline);
	const body = cleanShareLine(subject.text);
	switch (subject.kind) {
		case "post":
			return {
				body,
				close: `${byline || title} on Update Night`,
				quote: true,
			};
		case "news":
			return {
				body,
				close: byline ? `Via ${byline}, on Update Night` : "On Update Night",
				lead: title,
			};
		case "person":
			return { body, close: "On Update Night", lead: title };
		case "project":
			return {
				body,
				close: "On Update Night",
				lead: byline ? `${title} by ${byline}` : title,
			};
		default:
			return {
				body,
				close: ENTRY_KINDS.has(subject.kind)
					? "Found it on Update Night"
					: "On Update Night",
				lead: byline && byline !== title ? `${title} by ${byline}` : title,
			};
	}
}

function join(lead: string | undefined, body: string, tail: string): string {
	return [lead, body, tail].filter(Boolean).join("\n\n");
}

/**
 * One network's caption for a subject, ending with the link. The body is
 * cut at a word to fit the network's limit (counted the way that network
 * counts), and left out when too little of it would fit.
 */
export function buildCaption(
	network: CaptionNetwork,
	subject: ShareSubject,
	url: string
): string {
	const { body = "", close, lead, quote } = partsOf(subject);
	const tail = `${close}\n${url}`;
	const limit = CAPTION_LIMITS[network];
	// Adding the body adds itself, its quotes and one blank line.
	const frame = captionLength(network, join(lead, "", tail));
	const marks = quote ? 2 : 0;
	const room = Math.min(
		BODY_MAX[network] - marks,
		(limit ?? Number.POSITIVE_INFINITY) - frame - 2 - marks
	);
	let text = "";
	if (body && room >= Math.min(MIN_BODY, body.length)) {
		const cut = clampFor(network, body, room);
		text = quote ? `"${cut}"` : cut;
	}
	const caption = join(lead, text, tail);
	if (limit === null || captionLength(network, caption) <= limit) {
		return caption;
	}
	// A very long title: cut the first line too, so the link always fits.
	const leadRoom = limit - captionLength(network, tail) - 2;
	return join(clampFor(network, lead ?? "", Math.max(leadRoom, 1)), "", tail);
}

/** Every network's caption, each with its own tracked link. */
export function buildCaptions(
	subject: ShareSubject,
	ref?: string | null
): Record<CaptionNetwork, string> {
	const entries = CAPTION_NETWORKS.map(
		(network) =>
			[
				network,
				buildCaption(network, subject, captionUrl(subject, network, ref)),
			] as const
	);
	return Object.fromEntries(entries) as Record<CaptionNetwork, string>;
}

/**
 * Where "Post" opens with the caption filled in. LinkedIn takes only a link,
 * so its caption is copied first and pasted there. Plain text has no network.
 */
export function captionIntentUrl(
	network: CaptionNetwork,
	caption: string,
	url: string
): string | null {
	const e = encodeURIComponent;
	switch (network) {
		case "x":
			return `https://x.com/intent/tweet?text=${e(caption)}`;
		case "threads":
			return `https://www.threads.com/intent/post?text=${e(caption)}`;
		case "bluesky":
			return `https://bsky.app/intent/compose?text=${e(caption)}`;
		case "linkedin":
			return `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`;
		default:
			return null;
	}
}

const FILE_UNSAFE = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;

/** The name a downloaded card is saved under, such as `updatenight-news-gpt-5-is-out.png`. */
export function cardFileName(subject: Pick<ShareSubject, "kind" | "title">) {
	const slug = subject.title
		.toLowerCase()
		.replace(FILE_UNSAFE, "-")
		.replace(EDGE_DASHES, "")
		.slice(0, 60)
		.replace(EDGE_DASHES, "");
	return `updatenight-${subject.kind}${slug ? `-${slug}` : ""}.png`;
}
