/**
 * The name and the address slug of a new outlet. Pure functions: no
 * network, no database.
 */
import { slugify } from "../bulk/extract-rules.ts";
import type { OutletPlatform, OutletRef } from "./outlet-key.ts";

const PLATFORM_WORDS =
	"x|twitter|linkedin|youtube|github|medium|reddit|bluesky|threads|substack|instagram|tiktok|hugging face";
const ON_PLATFORM_RE = new RegExp(` on (${PLATFORM_WORDS})$`, "i");
const VIA_RE = / via /i;
const PARENS_RE = / ?\([^()]*\)$/;

/**
 * Drops " via ..." and all after it. A plain search for the first " via ",
 * so a name with many of them costs one pass, not one per " via ".
 */
function withoutVia(name: string): string {
	const at = name.search(VIA_RE);
	return at === -1 ? name : name.slice(0, at);
}

const NAME_SUFFIXES: ((name: string) => string)[] = [
	(name) => name.replace(ON_PLATFORM_RE, ""),
	withoutVia,
	(name) => name.replace(PARENS_RE, ""),
];
/**
 * What a story calls its source when it only names the platform ("GitHub
 * (cline/cline)" cleans to "GitHub"): never the name of an account on it.
 */
const PLATFORM_NAME_RE = new RegExp(
	`^(${PLATFORM_WORDS}|hugging face blog|github community|github gist)$`,
	"i"
);
const SPACES_RE = /\s+/g;
const MAX_NAME = 100;

/**
 * The name of an outlet from the source line of one story: "Hassan
 * (@nutlope) on X" is "Hassan", "CNA (citing Bloomberg News)" is "CNA".
 */
export function cleanOutletName(sourceName: string): string {
	let name = sourceName.replace(SPACES_RE, " ").trim();
	for (let pass = 0; pass < 3; pass++) {
		const before = name;
		for (const dropSuffix of NAME_SUFFIXES) {
			name = dropSuffix(name).trim();
		}
		if (name === before) {
			break;
		}
	}
	return name.slice(0, MAX_NAME).trim();
}

/** The name an outlet goes by when its stories give none worth keeping. */
export function fallbackOutletName(ref: OutletRef): string {
	return ref.platform === "x" && ref.account
		? `@${ref.account}`
		: (ref.account ?? ref.host);
}

const WORD_RE = /[a-z0-9]+/g;
const DASH_RE = /-/g;
/** Host labels and name words too common to tie a name to a host. */
const GENERIC_WORDS = new Set([
	"app",
	"blog",
	"blogs",
	"com",
	"dev",
	"docs",
	"labs",
	"net",
	"news",
	"org",
	"research",
	"the",
	"www",
]);
/** How many letters a host label may add to a name ("qwen" in "qwenlm"). */
const LABEL_EXTRA = 2;
const MIN_WORD = 3;
const MIN_PREFIX = 4;

function nameWords(name: string): string[] {
	return name.toLowerCase().match(WORD_RE) ?? [];
}

/** A name in one form for comparing: "Mistral  AI" and "mistral ai" are one. */
export function nameKey(name: string): string {
	return nameWords(name).join(" ");
}

/** A name run together, letters and digits only: "Kibo UI" is "kiboui". */
export function compactName(name: string): string {
	return nameWords(name).join("");
}

/** A host label or handle as a name would write it: "Kibo-UI" is "kiboui". */
export function plainLabel(label: string): string {
	return label.toLowerCase().replace(DASH_RE, "");
}

/**
 * The test a name run together passes against one host label or handle:
 * it is the label, or the label's start with at most a few letters more
 * ("qwen" in "qwenlm"). Both the outlet and the maker name rules use it.
 */
export function compactFitsLabel(compact: string, label: string): boolean {
	return (
		(compact.length >= MIN_WORD && label === compact) ||
		(compact.length >= MIN_PREFIX &&
			label.startsWith(compact) &&
			label.length - compact.length <= LABEL_EXTRA)
	);
}

const HANDLE_PARTS_RE = /[-_.]+/;

/**
 * Whether a publisher's name is plainly a code account's handle, so the
 * publisher is the account and not one product of it: a word of the name
 * or all of it starts or ends the handle, or is one of its parts ("Astro"
 * and withastro, "rUv" and ruvnet, "Kuber Mehta" and kuberwastaken,
 * "Tauri" and tauri-apps), or a part of the handle starts the name
 * ("LlamaIndex" and run-llama). "Mole" is not tw93.
 */
export function nameFitsHandle(name: string, handle: string): boolean {
	const parts = handle.toLowerCase().split(HANDLE_PARTS_RE).filter(Boolean);
	const whole = parts.join("");
	const compact = compactName(name);
	const pieces = [...nameWords(name), compact].filter(
		(piece) => piece.length >= MIN_WORD && !GENERIC_WORDS.has(piece)
	);
	return (
		pieces.some(
			(piece) =>
				parts.includes(piece) ||
				whole.startsWith(piece) ||
				whole.endsWith(piece)
		) ||
		parts.some(
			(part) =>
				part.length >= MIN_PREFIX &&
				!GENERIC_WORDS.has(part) &&
				compact.startsWith(part)
		)
	);
}

/**
 * Whether a name is plainly the name of a host: one of its words, all of it
 * run together, or its initials is a label of the host ("Mistral AI" and
 * mistral.ai, "Black Forest Labs" and bfl.ai, "Google" and blog.google,
 * "Qwen" and qwenlm.github.io). A story that calls redis.io "GitHub" fails.
 */
export function nameFitsHost(name: string, host: string): boolean {
	const words = nameWords(name);
	const compact = words.join("");
	const initials =
		words.length > 1 ? words.map((word) => word[0]).join("") : "";
	// A dash in a host is a space in the name ("Kibo UI" at kibo-ui.com).
	const labels = host
		.toLowerCase()
		.split(".")
		.filter((label) => !GENERIC_WORDS.has(label))
		.map(plainLabel);
	return labels.some(
		(label) =>
			words.some(
				(word) =>
					word.length >= MIN_WORD && !GENERIC_WORDS.has(word) && word === label
			) ||
			compactFitsLabel(compact, label) ||
			(initials.length >= MIN_WORD && label === initials)
	);
}

/**
 * The name one story gives its outlet. On a platform, a source line that
 * only names the platform or a repository ("cline/cline") says nothing
 * about the account, so the account's handle is used. A site called by a
 * platform's name it is not ("GitHub" for a redis.io story) goes by its host.
 */
export function outletName(ref: OutletRef, sourceName: string): string {
	const name = cleanOutletName(sourceName);
	const namesPlatform = PLATFORM_NAME_RE.test(name);
	const unusable =
		!name ||
		(ref.account !== undefined && (namesPlatform || name.includes("/"))) ||
		(ref.account === undefined &&
			namesPlatform &&
			!nameFitsHost(name, ref.host));
	return unusable ? fallbackOutletName(ref) : name;
}

const SLUG_END_RE = /-+$/;

/** The slug rule of the catalog, without the dash a cut at 80 can leave. */
export function outletSlug(value: string): string {
	return slugify(value).replace(SLUG_END_RE, "");
}

const PLATFORM_SLUG_SUFFIX: Partial<Record<OutletPlatform, string>> = {
	bluesky: "bluesky",
	github: "github",
	huggingface: "huggingface",
	instagram: "instagram",
	linkedin: "linkedin",
	medium: "medium",
	reddit: "reddit",
	substack: "substack",
	threads: "threads",
	tiktok: "tiktok",
	x: "x",
	youtube: "youtube",
};

/**
 * Slugs to try for a new outlet, best first. An account goes by its handle,
 * which is what its page shows after the @, then by its handle and
 * platform; a site goes by its name, then by its host.
 */
export function outletSlugCandidates(ref: OutletRef, name: string): string[] {
	const candidates: string[] = [];
	const suffix = PLATFORM_SLUG_SUFFIX[ref.platform];
	if (ref.account && suffix) {
		const handle = outletSlug(ref.account);
		candidates.push(handle, handle && `${handle}-${suffix}`);
	}
	candidates.push(outletSlug(name), outletSlug(ref.key));
	return [...new Set(candidates.filter(Boolean))];
}
