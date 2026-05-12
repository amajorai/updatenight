import { Hono } from "hono";

const seo = new Hono();

seo.get("/sitemap.xml", async (c) => {
	const { connectMongo, Entry } = await import("@updatenight/db");
	await connectMongo();

	const entries = await Entry.find({ status: "published" })
		.select("kind slug updatedAt")
		.lean();

	const base = "https://updatenight.com";
	const now = new Date().toISOString();

	const staticUrls: Array<{ loc: string; priority: string; lastmod?: string }> =
		[
			{ loc: base, priority: "1.0" },
			{ loc: `${base}/tools`, priority: "0.9" },
			{ loc: `${base}/skills`, priority: "0.9" },
			{ loc: `${base}/mcp`, priority: "0.9" },
			{ loc: `${base}/news`, priority: "0.8" },
			{ loc: `${base}/pricing`, priority: "0.7" },
		];

	const entryUrls = entries.map((e) => ({
		loc: `${base}/${e.kind}s/${e.slug}`,
		lastmod: e.updatedAt.toISOString(),
		priority: "0.6",
	}));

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

	return c.text(xml, 200, { "content-type": "application/xml; charset=utf-8" });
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
