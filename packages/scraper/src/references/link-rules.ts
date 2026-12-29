/**
 * Which links of a public post or project may be the page of a tool. Pure:
 * no database and no fetch, so a link that is dropped here costs nothing.
 */
import { keepableUrls } from "../bulk/canonical-url.ts";

/**
 * Hosts whose links show a post, a video or somebody's own file, never the
 * page of a tool, and link shorteners, which do not say where they lead.
 */
const NOT_A_TOOL_HOSTS = [
	"bit.ly",
	"bsky.app",
	"calendly.com",
	"docs.google.com",
	"drive.google.com",
	"dropbox.com",
	"facebook.com",
	"forms.gle",
	"gist.github.com",
	"goo.gl",
	"instagram.com",
	"linkedin.com",
	"lnkd.in",
	"loom.com",
	"meet.google.com",
	"notion.site",
	"photos.google.com",
	"pinterest.com",
	"reddit.com",
	"redd.it",
	"t.co",
	"threads.com",
	"threads.net",
	"tiktok.com",
	"tinyurl.com",
	"twitch.tv",
	"vimeo.com",
	"wa.me",
	"x.com",
	"youtube.com",
	"zoom.us",
] as const;

/** Names that never belong to a public site. */
const LOCAL_SUFFIXES = [
	"example",
	"internal",
	"invalid",
	"lan",
	"local",
	"localhost",
	"test",
] as const;

const IP_ADDRESS_RE = /^[\d.]+$/;
/** A parameter that opens something for whoever holds the link. */
const SECRET_PARAM_RE =
	/(?:^|[-_.])(?:access|auth|code|invite|key|pass|password|secret|session|sig|signature|token)(?:$|[-_.])|apikey|token$/i;

function onHost(host: string, domain: string): boolean {
	return host === domain || host.endsWith(`.${domain}`);
}

/**
 * A repository or a folder of one. Issues, pull requests, single files and
 * the pages of a person are not tools.
 */
function isGithubTool(url: URL): boolean {
	const [owner, repo, section] = url.pathname.split("/").filter(Boolean);
	return (
		Boolean(owner && repo) && (section === undefined || section === "tree")
	);
}

/** Whether a canonical link may be the page of a tool. */
export function mayBeTool(canonical: string): boolean {
	const url = new URL(canonical);
	const host = url.hostname;
	if (
		url.port ||
		!host.includes(".") ||
		host.startsWith("[") ||
		IP_ADDRESS_RE.test(host) ||
		LOCAL_SUFFIXES.some((suffix) => host.endsWith(`.${suffix}`)) ||
		NOT_A_TOOL_HOSTS.some((domain) => onHost(host, domain))
	) {
		return false;
	}
	for (const name of url.searchParams.keys()) {
		if (SECRET_PARAM_RE.test(name)) {
			return false;
		}
	}
	return host === "github.com" ? isGithubTool(url) : true;
}

/** The canonical links of `urls` that may be tools, each once. */
export function toolLinks(urls: readonly string[]): string[] {
	return keepableUrls(urls).filter(mayBeTool);
}
