/**
 * Hosts many people share. On a hosting platform each customer has their own
 * subdomain, so only that full subdomain can be proven and nothing above it.
 * On a site where people only have a path nothing can be proven at all.
 */

/** Suffixes under which anyone gets a subdomain. */
const SUBDOMAIN_HOSTS = new Set([
	"amazonaws.com",
	"appspot.com",
	"azurecontainerapps.io",
	"azurestaticapps.net",
	"azurewebsites.net",
	"base44.app",
	"bearblog.dev",
	"bitbucket.io",
	"blogspot.com",
	"bolt.host",
	"bubbleapps.io",
	"canva.site",
	"carrd.co",
	"cloudapp.net",
	"cloudfront.net",
	"codeberg.page",
	"convex.app",
	"convex.site",
	"csb.app",
	"deno.dev",
	"deno.net",
	"duckdns.org",
	"elasticbeanstalk.com",
	"eu.org",
	"expo.app",
	"figma.site",
	"firebaseapp.com",
	"fly.dev",
	"framer.app",
	"framer.media",
	"framer.website",
	"ghost.io",
	"gitbook.io",
	"github.dev",
	"github.io",
	"githubusercontent.com",
	"gitlab.io",
	"glitch.me",
	"googleapis.com",
	"googleusercontent.com",
	"gradio.live",
	"hashnode.dev",
	"herokuapp.com",
	"hf.space",
	"is-a.dev",
	"itch.io",
	"js.org",
	"koyeb.app",
	"loca.lt",
	"lovable.app",
	"lovableproject.com",
	"mintlify.app",
	"myshopify.com",
	"neocities.org",
	"netlify.app",
	"ngrok-free.app",
	"ngrok-free.dev",
	"ngrok.app",
	"ngrok.dev",
	"ngrok.io",
	"nip.io",
	"notion.site",
	"ondigitalocean.app",
	"onrender.com",
	"pages.dev",
	"pythonanywhere.com",
	"r2.dev",
	"railway.app",
	"readthedocs.io",
	"repl.co",
	"replit.app",
	"replit.dev",
	"run.app",
	"softr.app",
	"sslip.io",
	"stackblitz.io",
	"streamlit.app",
	"substack.com",
	"supabase.co",
	"super.site",
	"surge.sh",
	"tiiny.site",
	"trycloudflare.com",
	"tumblr.com",
	"up.railway.app",
	"v0.app",
	"v0.build",
	"val.run",
	"vercel.app",
	"vercel.dev",
	"vusercontent.net",
	"web.app",
	"webcontainer.io",
	"webflow.io",
	"weebly.com",
	"windows.net",
	"wixsite.com",
	"wixstudio.com",
	"wordpress.com",
	"workers.dev",
	"zeabur.app",
]);

/** Sites where a project is one path among everybody's. */
const PATH_HOSTS = new Set([
	"addons.mozilla.org",
	"apps.apple.com",
	"apps.microsoft.com",
	"bitbucket.org",
	"bsky.app",
	"chatgpt.com",
	"chromewebstore.google.com",
	"claude.ai",
	"codeberg.org",
	"codepen.io",
	"crates.io",
	"devpost.com",
	"discord.com",
	"discord.gg",
	"docs.google.com",
	"drive.google.com",
	"figma.com",
	"gist.github.com",
	"github.com",
	"gitlab.com",
	"huggingface.co",
	"linkedin.com",
	"loom.com",
	"marketplace.visualstudio.com",
	"medium.com",
	"notion.so",
	"npmjs.com",
	"play.google.com",
	"plugins.jetbrains.com",
	"producthunt.com",
	"pypi.org",
	"raw.githubusercontent.com",
	"raycast.com",
	"reddit.com",
	"s3.amazonaws.com",
	"sites.google.com",
	"storage.googleapis.com",
	"t.me",
	"testflight.apple.com",
	"twitter.com",
	"x.com",
	"youtu.be",
	"youtube.com",
]);

/** Free mail anyone can sign up for: an address there proves no company. */
const FREE_MAIL = new Set([
	"126.com",
	"163.com",
	"aol.com",
	"duck.com",
	"fastmail.com",
	"foxmail.com",
	"googlemail.com",
	"gmail.com",
	"gmx.com",
	"gmx.de",
	"gmx.net",
	"hey.com",
	"hotmail.com",
	"icloud.com",
	"live.com",
	"mac.com",
	"mail.com",
	"mail.ru",
	"me.com",
	"msn.com",
	"naver.com",
	"outlook.com",
	"pm.me",
	"privaterelay.appleid.com",
	"proton.me",
	"protonmail.com",
	"qq.com",
	"rocketmail.com",
	"tuta.io",
	"tutanota.com",
	"web.de",
	"yahoo.com",
	"yandex.com",
	"yandex.ru",
	"ymail.com",
	"zoho.com",
	"zohomail.com",
]);
/** The country versions of the same services: yahoo.co.uk, hotmail.fr. */
const FREE_MAIL_COUNTRY =
	/^(?:gmx|hotmail|live|outlook|yahoo|yandex)\.(?:com?\.)?[a-z]{2}$/;

const TRAILING_DOT_RE = /\.$/;

/** True when the host sits under a platform where anyone gets a subdomain. */
export function onSharedHost(host: string): boolean {
	return parentDomains(host).some((domain) => SUBDOMAIN_HOSTS.has(domain));
}

/** True when nobody can prove this host for one project. */
export function isUnprovableHost(host: string): boolean {
	return SUBDOMAIN_HOSTS.has(host) || PATH_HOSTS.has(host);
}

/** The host and every domain above it: a.b.com gives a.b.com and b.com. */
export function parentDomains(host: string): string[] {
	const labels = host.split(".");
	return labels.slice(0, -1).map((_, index) => labels.slice(index).join("."));
}

/**
 * True when a proof of `domain` also speaks for `host`: the same name, or a
 * subdomain of it. Under a shared host only the same name counts, since the
 * subdomains can belong to other people.
 */
export function domainCovers(domain: string, host: string): boolean {
	const clean = host.toLowerCase().replace(TRAILING_DOT_RE, "");
	if (clean === domain || clean === `www.${domain}`) {
		return true;
	}
	return clean.endsWith(`.${domain}`) && !onSharedHost(domain);
}

/** True for a mail domain that anyone can get an address on. */
export function isFreeMail(domain: string): boolean {
	return FREE_MAIL.has(domain) || FREE_MAIL_COUNTRY.test(domain);
}
