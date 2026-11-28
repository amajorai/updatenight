import { Hono } from "hono";

const seo = new Hono();

/** Sitemap and feed hold only public catalog data, never viewer data. */
export const SEO_CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

const TRAILING_SLASHES = /\/+$/;

/**
 * Public origin of the web app. The API host serves these files too, but every
 * URL inside them points at the web host.
 */
export function siteUrl(): string {
	return (
		process.env.SITE_URL ||
		process.env.NEXT_PUBLIC_SITE_URL ||
		"https://app.updatenight.com"
	).replace(TRAILING_SLASHES, "");
}

export interface SitemapPath {
	lastmod?: string;
	path: string;
	priority: string;
}

interface SitemapEntryDoc {
	componentLibrarySlug?: string;
	componentSlug?: string;
	kind: string;
	slug: string;
	updatedAt?: Date;
}

const KIND_PREFIX: Record<string, string> = {
	tool: "/tools",
	skill: "/skills",
	mcp: "/mcp",
	"component-library": "/libraries",
};

export function entrySitemapPath(entry: SitemapEntryDoc): SitemapPath | null {
	let path: string;
	if (entry.kind === "component") {
		if (!(entry.componentLibrarySlug && entry.componentSlug)) {
			return null;
		}
		path = `/libraries/${encodeURIComponent(entry.componentLibrarySlug)}/${encodeURIComponent(entry.componentSlug)}`;
	} else {
		const prefix = KIND_PREFIX[entry.kind];
		if (!prefix) {
			return null;
		}
		path = `${prefix}/${encodeURIComponent(entry.slug)}`;
	}
	return {
		path,
		lastmod: entry.updatedAt?.toISOString(),
		priority: entry.kind === "component" ? "0.7" : "0.6",
	};
}

export const STATIC_SITEMAP_PATHS: SitemapPath[] = [
	{ path: "/", priority: "1.0" },
	{ path: "/tools", priority: "0.9" },
	{ path: "/skills", priority: "0.9" },
	{ path: "/mcp", priority: "0.9" },
	{ path: "/libraries", priority: "0.9" },
	{ path: "/news", priority: "0.8" },
	{ path: "/publishers", priority: "0.8" },
	{ path: "/pricing", priority: "0.7" },
];

/** Published entries plus every publisher that has a published entry. */
async function loadSitemapPaths(): Promise<{
	entries: SitemapPath[];
	publishers: SitemapPath[];
}> {
	const { connectMongo, Brand, Entry } = await import("@updatenight/db");
	await connectMongo();

	const [entries, brandIds] = await Promise.all([
		Entry.find({ status: "published" })
			.select("kind slug updatedAt componentLibrarySlug componentSlug")
			.lean(),
		Entry.distinct("brandId", { status: "published" }),
	]);
	const brands = await Brand.find({ _id: { $in: brandIds } })
		.select("slug updatedAt")
		.lean();

	return {
		entries: entries.flatMap((entry) => {
			const item = entrySitemapPath(entry as SitemapEntryDoc);
			return item ? [item] : [];
		}),
		publishers: brands.map((brand) => ({
			path: `/publishers/${encodeURIComponent(brand.slug)}`,
			lastmod: (brand as { updatedAt?: Date }).updatedAt?.toISOString(),
			priority: "0.5",
		})),
	};
}

// JSON form of the sitemap for the web host, which builds its own
// /sitemap.xml with its own origin.
seo.get("/sitemap.json", async (c) => {
	const { entries, publishers } = await loadSitemapPaths();
	return c.json({ entries, publishers });
});

seo.get("/sitemap.xml", async (c) => {
	const { entries, publishers } = await loadSitemapPaths();
	const base = siteUrl();
	const now = new Date().toISOString();
	const allUrls = [...STATIC_SITEMAP_PATHS, ...entries, ...publishers];

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allUrls
	.map(
		(u) => `  <url>
    <loc>${escapeXml(`${base}${u.path === "/" ? "" : u.path}`)}</loc>
    <lastmod>${u.lastmod ?? now}</lastmod>
    <priority>${u.priority}</priority>
  </url>`
	)
	.join("\n")}
</urlset>`;

	return c.text(xml, 200, {
		"cache-control": SEO_CACHE_CONTROL,
		"content-type": "application/xml; charset=utf-8",
	});
});

seo.get("/robots.txt", (c) =>
	c.text(`User-agent: *
Allow: /
Disallow: /admin
Disallow: /account

Sitemap: ${siteUrl()}/sitemap.xml
`)
);

seo.get("/news.xml", async (c) => {
	const { connectMongo, News } = await import("@updatenight/db");
	await connectMongo();

	const items = await News.find({ status: "published" })
		.sort({ postedAt: -1 })
		.limit(50)
		.select("title summary sourceUrl sourceName postedAt")
		.lean();

	const base = siteUrl();
	const now = new Date().toISOString();
	const feedEntries = items
		.map(
			(n) => `  <entry>
    <title>${escapeXml(n.title)}</title>
    <link href="${escapeXml(n.sourceUrl)}?ref=updatenight"/>
    <id>${base}/news#${n._id}</id>
    <summary>${escapeXml(n.summary)}</summary>
    <updated>${n.postedAt.toISOString()}</updated>
    <author><name>${escapeXml(n.sourceName)}</name></author>
  </entry>`
		)
		.join("\n");

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Update Night News</title>
  <link href="${base}/news"/>
  <link rel="self" href="${base}/api/news.xml"/>
  <id>${base}/news</id>
  <updated>${now}</updated>
${feedEntries}
</feed>`;

	return c.text(xml, 200, {
		"cache-control": SEO_CACHE_CONTROL,
		"content-type": "application/atom+xml; charset=utf-8",
	});
});

function escapeXml(str: string): string {
	return str
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

export { seo };
