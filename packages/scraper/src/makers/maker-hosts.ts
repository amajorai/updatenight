/**
 * The host lists the maker rules add to the outlet rules (outlet-hosts.ts):
 * a tool directory meets package registries, paper archives and code
 * playgrounds, where the page of a tool is someone else's upload.
 */
import type { OutletPlatform } from "../outlets/outlet-key.ts";

/**
 * Hosts where a page below the front page is someone else's upload: a
 * package, a paper, a pen, a model, a listing. Such an address names no
 * maker (the registry did not make the package); the front page itself is
 * the host's own site. GitHub and Hugging Face are here for their own pages
 * ("github.com/marketplace/..."): an account on them is still its owner.
 */
export const UPLOAD_HOSTS = new Set([
	"addons.mozilla.org",
	"arxiv.org",
	"bitbucket.org",
	"civitai.com",
	"codeberg.org",
	"codepen.io",
	"codesandbox.io",
	"colab.research.google.com",
	"crates.io",
	"deno.land",
	"devpost.com",
	"figma.com",
	"github.com",
	"gitlab.com",
	"glama.ai",
	"glitch.com",
	"gumroad.com",
	"hub.docker.com",
	"huggingface.co",
	"jsfiddle.net",
	"jsr.io",
	"kaggle.com",
	"lobehub.com",
	"mcp.so",
	"microsoftedge.microsoft.com",
	"npmjs.com",
	"nuget.org",
	"observablehq.com",
	"ollama.com",
	"open-vsx.org",
	"openreview.net",
	"packagist.org",
	"paperswithcode.com",
	"pkg.go.dev",
	"pub.dev",
	"pypi.org",
	"replicate.com",
	"replit.com",
	"rubygems.org",
	"smithery.ai",
	"stackblitz.com",
]);

/**
 * Platforms whose accounts make tools: a person or company that publishes
 * on them. A subreddit is a community, not a maker.
 */
export const MAKER_PLATFORMS: ReadonlySet<OutletPlatform> = new Set([
	"bluesky",
	"github",
	"huggingface",
	"instagram",
	"linkedin",
	"medium",
	"site",
	"substack",
	"threads",
	"tiktok",
	"x",
	"youtube",
]);

/** Platforms where an account's handle is also how people find its maker elsewhere. */
export const CODE_PLATFORMS: ReadonlySet<OutletPlatform> = new Set([
	"github",
	"huggingface",
]);
