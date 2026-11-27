import { Hono } from "hono";

const seo = new Hono();

/** Sitemap and feed hold only public catalog data, never viewer data. */
export const SEO_CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

seo.get("/sitemap.xml", async (c) => {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();

	const entries = await Entry.find({ status: "published" })
		.select("kind slug updatedAt componentLibrarySlug componentSlug")
		.lean();

	const base = "https://updatenight.com";
	const now = new Date().toISOString();

	const staticUrls: Array<{ loc: string; priority: string; lastmod?: string }> =
		[
			{ loc: base, priority: "1.0" },
			{ loc: `${base}/tools`, priority: "0.9" },
			{ loc: `${base}/skills`, priority: "0.9" },
			{ loc: `${base}/mcp`, priority: "0.9" },
			{ loc: `${base}/libraries`, priority: "0.9" },
			{ loc: `${base}/news`, priority: "0.8" },
			{ loc: `${base}/pricing`, priority: "0.7" },
		];

	const entryUrls = entries.flatMap((entry) => {
		let path: string;
		switch (entry.kind) {
			case "tool":
				path = `/tools/${entry.slug}`;
				break;
			case "skill":
				path = `/skills/${entry.slug}`;
				break;
			case "mcp":
				path = `/mcp/${entry.slug}`;
				break;
			case "component-library":
				path = `/libraries/${entry.slug}`;
				break;
			case "component":
				if (!(entry.componentLibrarySlug && entry.componentSlug)) {
					return [];
				}
				path = `/libraries/${entry.componentLibrarySlug}/${entry.componentSlug}`;
				break;
			default:
				return [];
		}
		return [
			{
				loc: `${base}${path}`,
				lastmod: entry.updatedAt.toISOString(),
				priority: entry.kind === "component" ? "0.7" : "0.6",
			},
		];
	});

	const allUrls = [...staticUrls, ...entryUrls];

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allUrls
	.map(
		(u) => `  <url>
    <loc>${u.loc}</loc>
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

Sitemap: https://updatenight.com/api/sitemap.xml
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

	const now = new Date().toISOString();
	const feedEntries = items
		.map(
			(n) => `  <entry>
    <title>${escapeXml(n.title)}</title>
    <link href="${escapeXml(n.sourceUrl)}?ref=updatenight"/>
    <id>https://updatenight.com/news/${n._id}</id>
    <summary>${escapeXml(n.summary)}</summary>
    <updated>${n.postedAt.toISOString()}</updated>
    <author><name>${escapeXml(n.sourceName)}</name></author>
  </entry>`
		)
		.join("\n");

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Update Night News</title>
  <link href="https://updatenight.com/news"/>
  <link rel="self" href="https://updatenight.com/api/news.xml"/>
  <id>https://updatenight.com/news</id>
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
