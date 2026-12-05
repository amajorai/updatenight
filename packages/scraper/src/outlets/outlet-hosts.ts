/**
 * The host lists behind the outlet rules: pages of platforms that are not
 * accounts, hosts shared by many sites, and hosts that carry what other
 * people made. Kept apart from the rules so each list is easy to extend.
 */

/** First path segments of x.com that are pages of X, not accounts. */
export const X_PAGES = new Set([
	"compose",
	"explore",
	"hashtag",
	"home",
	"i",
	"intent",
	"messages",
	"notifications",
	"search",
	"settings",
	"share",
]);

/** First path segments of github.com that are pages of GitHub, not owners. */
export const GITHUB_PAGES = new Set([
	"about",
	"apps",
	"blog",
	"codespaces",
	"collections",
	"copilot",
	"customer-stories",
	"enterprise",
	"events",
	"explore",
	"features",
	"issues",
	"login",
	"marketplace",
	"mcp",
	"models",
	"notifications",
	"pricing",
	"pulls",
	"readme",
	"resources",
	"search",
	"security",
	"settings",
	"solutions",
	"sponsors",
	"topics",
	"trending",
]);

/**
 * First path segments of gist.github.com that are pages of GitHub's gist
 * site, not owners: lists of other people's gists and the sign-in pages.
 */
export const GIST_PAGES = new Set([
	"auth",
	"discover",
	"forked",
	"join",
	"login",
	"logout",
	"mine",
	"search",
	"session",
	"starred",
]);

/** The host of GitHub Pages: "<owner>.github.io" is the GitHub owner's. */
export const GITHUB_PAGES_HOST = "github.io";

/** First path segments of medium.com that are pages of Medium. */
export const MEDIUM_PAGES = new Set([
	"about",
	"m",
	"me",
	"p",
	"plans",
	"search",
	"tag",
	"topic",
]);

/**
 * First path segments of huggingface.co that are pages of Hugging Face
 * itself: its own blog posts, docs and changelog are stories of Hugging
 * Face, not of an account.
 */
export const HUGGINGFACE_PAGES = new Set([
	"blog",
	"changelog",
	"chat",
	"docs",
	"enterprise",
	"join",
	"learn",
	"login",
	"models",
	"new",
	"papers",
	"pricing",
	"search",
	"settings",
	"tasks",
]);

/**
 * First path segments of huggingface.co that name the owner in the next
 * segment ("spaces/<owner>/<name>").
 */
export const HUGGINGFACE_OWNER_PREFIXES = new Set([
	"collections",
	"datasets",
	"posts",
	"spaces",
]);

/** The account of Hugging Face itself, which is the site, not an outlet of its own. */
export const HUGGINGFACE_SELF = "huggingface";

/**
 * Hosts where every subdomain is somebody else's site: a story on
 * "name.substack.com" is never a story of Substack.
 */
export const SHARED_HOSTS = [
	"appspot.com",
	"azurewebsites.net",
	"bearblog.dev",
	"beehiiv.com",
	"blogspot.com",
	"carrd.co",
	"codeberg.page",
	"deno.dev",
	"devpost.com",
	"firebaseapp.com",
	"fly.dev",
	"framer.app",
	"framer.website",
	"ghost.io",
	"gitbook.io",
	"github.io",
	"gitlab.io",
	"glitch.me",
	"hashnode.dev",
	"herokuapp.com",
	"hf.space",
	"itch.io",
	"lovable.app",
	"medium.com",
	"mintlify.app",
	"neocities.org",
	"netlify.app",
	"notion.site",
	"onrender.com",
	"pages.dev",
	"railway.app",
	"readthedocs.io",
	"replit.app",
	"streamlit.app",
	"substack.com",
	"surge.sh",
	"tumblr.com",
	"vercel.app",
	"web.app",
	"webflow.io",
	"wixsite.com",
	"wordpress.com",
	"workers.dev",
];

/**
 * Sites of their own on a big company's host: Hacker News is an outlet,
 * but not a story of Y Combinator, so it never joins the site above it.
 */
export const STANDALONE_HOSTS = new Set(["news.ycombinator.com"]);

/**
 * Hosts whose addresses name no outlet: stores, file and page hosts, launch
 * boards and link shorteners carry what other people made. Filing a story
 * there under the host would hand everyone's apps, podcasts and launches to
 * one profile ("Spotify", "Product Hunt"), so such a story stays unlinked.
 */
export const NO_OUTLET_HOSTS = new Set([
	"apps.apple.com",
	"bit.ly",
	"buff.ly",
	"chromewebstore.google.com",
	"dlvr.it",
	"docs.google.com",
	"drive.google.com",
	"facebook.com",
	"goo.gl",
	"is.gd",
	"lnkd.in",
	"marketplace.visualstudio.com",
	"open.spotify.com",
	"ow.ly",
	"play.google.com",
	"podcasts.apple.com",
	"producthunt.com",
	"sites.google.com",
	"t.co",
	"tinyurl.com",
	"trib.al",
]);

/** First path segments of instagram.com that are pages or posts, not accounts. */
export const INSTAGRAM_PAGES = new Set([
	"accounts",
	"explore",
	"p",
	"reel",
	"reels",
	"stories",
	"tv",
]);

/** Second-level labels that are part of a country suffix ("co.uk"). */
export const SUFFIX_LABELS = new Set([
	"ac",
	"co",
	"com",
	"edu",
	"gov",
	"net",
	"org",
]);

export function isSharedHost(host: string): boolean {
	return SHARED_HOSTS.some((shared) => host.endsWith(`.${shared}`));
}
