import { serverSiteUrl } from "@updatenight/env/site";
import {
	type EntryPathFields,
	entryPagePath,
} from "@updatenight/types/entry-path";
import { Hono } from "hono";
import { connectedDb } from "../lib/connected-db.ts";
import { escapeXml, withRef } from "../lib/feed-xml.ts";
import { indexableComponents } from "../lib/indexable-components.ts";
import { PUBLISHED_NEWS } from "../lib/news-list.ts";
import { ARTICLE_POSTS, LISTED } from "./community-visibility.ts";

const seo = new Hono();

/** Sitemap and feed hold only public catalog data, never viewer data. */
export const SEO_CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

export interface SitemapPath {
	lastmod?: string;
	path: string;
	priority: string;
}

interface SitemapEntryDoc extends EntryPathFields {
	_id?: unknown;
	updatedAt?: Date;
}

export function entrySitemapPath(entry: SitemapEntryDoc): SitemapPath | null {
	const path = entryPagePath(entry);
	if (!path) {
		return null;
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

/**
 * Published entries plus every publisher with something public on its page:
 * a published entry or, for a news outlet, a published story.
 */
async function loadSitemapPaths(): Promise<{
	entries: SitemapPath[];
	publishers: SitemapPath[];
}> {
	const { Brand, Entry } = await connectedDb();

	const components = await indexableComponents();
	const [entries, brandFilter] = await Promise.all([
		Entry.find({ status: "published" })
			.select("kind slug updatedAt componentLibrarySlug componentSlug")
			.lean<SitemapEntryDoc[]>(),
		publishedBrandFilter(),
	]);
	const brands = await Brand.find(brandFilter).select("slug updatedAt").lean();

	return {
		entries: entries.flatMap((entry) => {
			if (entry.kind === "component" && !components.has(String(entry._id))) {
				return [];
			}
			const item = entrySitemapPath(entry);
			return item ? [item] : [];
		}),
		publishers: brands.map((brand) => ({
			path: `/publishers/${encodeURIComponent(brand.slug)}`,
			lastmod: (brand as { updatedAt?: Date }).updatedAt?.toISOString(),
			priority: "0.5",
		})),
	};
}

/** URLs per sitemap file; the protocol allows 50,000, this leaves room. */
export const SITEMAP_PAGE_SIZE = 45_000;

/** Parts of the sitemap index that come from the database. */
export const SITEMAP_PARTS = [
	"articles",
	"tools",
	"skills",
	"mcp",
	"libraries",
	"components",
	"publishers",
	"news",
	"people",
] as const;
export type SitemapPart = (typeof SITEMAP_PARTS)[number];

type EntryPart = "components" | "libraries" | "mcp" | "skills" | "tools";
const ENTRY_PARTS: EntryPart[] = [
	"tools",
	"skills",
	"mcp",
	"libraries",
	"components",
];

const PUBLISHED = { status: "published" };
const NON_EMPTY = { $nin: [null, ""] };

/** Published entries of each entry part, with the fields their URL needs. */
export const PART_ENTRY_FILTER: Record<EntryPart, Record<string, unknown>> = {
	tools: { ...PUBLISHED, kind: "tool" },
	skills: { ...PUBLISHED, kind: "skill" },
	mcp: { ...PUBLISHED, kind: "mcp" },
	libraries: { ...PUBLISHED, kind: "component-library" },
	components: {
		...PUBLISHED,
		kind: "component",
		componentLibrarySlug: NON_EMPTY,
		componentSlug: NON_EMPTY,
	},
};

/**
 * Published news, the same stories /api/news/:id answers; each has its own
 * page (/news/<id>) on the web host.
 */
export const PUBLISHED_NEWS_FILTER = PUBLISHED_NEWS;

/** Site path of a news story's own page, as the web host builds it. */
export function newsItemSitemapPath(story: {
	_id: unknown;
	postedAt?: Date;
	updatedAt?: Date;
}): SitemapPath {
	const lastmod = story.updatedAt ?? story.postedAt;
	return {
		path: `/news/${encodeURIComponent(String(story._id))}`,
		lastmod: lastmod?.toISOString(),
		priority: "0.5",
	};
}

/** Published articles of public profiles; each has a page (/articles/<id>). */
export const LISTED_ARTICLES_FILTER = {
	...LISTED,
	...ARTICLE_POSTS,
	deletedAt: null,
};

/** Only profiles their owner made public have a public page. */
export const PUBLIC_PROFILE_FILTER = { isPublic: true };

/** Google News lists articles of the last two days only. */
export const NEWS_SITEMAP_WINDOW_MS = 48 * 60 * 60 * 1000;
/** A Google News sitemap holds at most 1,000 articles. */
export const NEWS_SITEMAP_LIMIT = 1000;

/** Published news posted inside the news sitemap window before `now`. */
export function recentNewsFilter(now: Date): Record<string, unknown> {
	return {
		...PUBLISHED,
		postedAt: {
			$gte: new Date(now.getTime() - NEWS_SITEMAP_WINDOW_MS),
			$lte: now,
		},
	};
}

export function isSitemapPart(value: string): value is SitemapPart {
	return (SITEMAP_PARTS as readonly string[]).includes(value);
}

/** Page number of a part from the query: a whole number from 0, or null. */
export function parseSitemapPage(value: string | undefined): number | null {
	if (value === undefined || value === "") {
		return 0;
	}
	const page = Number(value);
	return Number.isInteger(page) && page >= 0 ? page : null;
}

function isEntryPart(part: SitemapPart): part is EntryPart {
	return part in PART_ENTRY_FILTER;
}

/**
 * The publishers the sitemap lists: the makers of a published entry and the
 * outlets of a published news story, each once. A publisher with neither has
 * an empty page and stays out.
 */
async function publishedBrandFilter() {
	const { Entry, News } = await import("@updatenight/db");
	const [makerIds, outletIds] = await Promise.all([
		Entry.distinct("brandId", PUBLISHED),
		News.distinct("brandId", PUBLISHED),
	]);
	const seen = new Set<string>();
	const brandIds = [...makerIds, ...outletIds].filter((id) => {
		const key = id === null || id === undefined ? "" : String(id);
		if (!key || seen.has(key)) {
			return false;
		}
		seen.add(key);
		return true;
	});
	return { _id: { $in: brandIds } };
}

/** The filter of a part. Of the components, only those with enough to show. */
async function entryPartFilter(
	part: EntryPart
): Promise<Record<string, unknown>> {
	const filter = PART_ENTRY_FILTER[part];
	return part === "components"
		? { ...filter, _id: { $in: [...(await indexableComponents())] } }
		: filter;
}

/** How many URLs each part has, so the web host knows its sitemap files. */
async function loadSitemapCounts(): Promise<Record<SitemapPart, number>> {
	const { Brand, BuilderProfile, CommunityPost, Entry, News } =
		await connectedDb();
	const [tools, skills, mcp, libraries, components] = await Promise.all(
		ENTRY_PARTS.map(async (part) =>
			Entry.countDocuments(await entryPartFilter(part))
		)
	);
	const publishers = await Brand.countDocuments(await publishedBrandFilter());
	const news = await News.countDocuments(PUBLISHED_NEWS_FILTER);
	const people = await BuilderProfile.countDocuments(PUBLIC_PROFILE_FILTER);
	const articles = await CommunityPost.countDocuments(LISTED_ARTICLES_FILTER);
	return {
		articles,
		tools,
		skills,
		mcp,
		libraries,
		components,
		publishers,
		news,
		people,
	};
}

/** One page of one part, in a stable order (by id) so pages never overlap. */
async function loadSitemapPart(
	part: SitemapPart,
	page: number
): Promise<SitemapPath[]> {
	const { Brand, BuilderProfile, CommunityPost, Entry, News } =
		await connectedDb();
	const skip = page * SITEMAP_PAGE_SIZE;
	if (isEntryPart(part)) {
		const entries = await Entry.find(await entryPartFilter(part))
			.sort({ _id: 1 })
			.skip(skip)
			.limit(SITEMAP_PAGE_SIZE)
			.select("kind slug updatedAt componentLibrarySlug componentSlug")
			.lean<SitemapEntryDoc[]>();
		return entries.flatMap((entry) => {
			const item = entrySitemapPath(entry);
			return item ? [item] : [];
		});
	}
	if (part === "publishers") {
		const brands = await Brand.find(await publishedBrandFilter())
			.sort({ _id: 1 })
			.skip(skip)
			.limit(SITEMAP_PAGE_SIZE)
			.select("slug updatedAt")
			.lean<{ slug: string; updatedAt?: Date }[]>();
		return brands.map((brand) => ({
			path: `/publishers/${encodeURIComponent(brand.slug)}`,
			lastmod: brand.updatedAt?.toISOString(),
			priority: "0.5",
		}));
	}
	if (part === "news") {
		const stories = await News.find(PUBLISHED_NEWS_FILTER)
			.sort({ _id: 1 })
			.skip(skip)
			.limit(SITEMAP_PAGE_SIZE)
			.select("postedAt updatedAt")
			.lean<{ _id: unknown; postedAt?: Date; updatedAt?: Date }[]>();
		return stories.map(newsItemSitemapPath);
	}
	if (part === "articles") {
		const posts = await CommunityPost.find(LISTED_ARTICLES_FILTER)
			.sort({ _id: 1 })
			.skip(skip)
			.limit(SITEMAP_PAGE_SIZE)
			.select("article.editedAt createdAt")
			.lean<
				{ _id: unknown; article: { editedAt?: Date | null }; createdAt: Date }[]
			>();
		return posts.map((post) => ({
			path: `/articles/${post._id}`,
			lastmod: (post.article.editedAt ?? post.createdAt).toISOString(),
			priority: "0.6",
		}));
	}
	const profiles = await BuilderProfile.find(PUBLIC_PROFILE_FILTER)
		.sort({ _id: 1 })
		.skip(skip)
		.limit(SITEMAP_PAGE_SIZE)
		.select("handle updatedAt")
		.lean<{ handle: string; updatedAt?: Date }[]>();
	return profiles.map((profile) => ({
		path: `/people/${encodeURIComponent(profile.handle)}`,
		lastmod: profile.updatedAt?.toISOString(),
		priority: "0.4",
	}));
}

export interface RecentNewsItem {
	id: string;
	postedAt: string;
	title: string;
}

async function loadRecentNews(now: Date): Promise<RecentNewsItem[]> {
	const { News } = await connectedDb();
	const items = await News.find(recentNewsFilter(now))
		.sort({ postedAt: -1 })
		.limit(NEWS_SITEMAP_LIMIT)
		.select("title postedAt")
		.lean<{ _id: unknown; postedAt: Date; title: string }[]>();
	return items.map((item) => ({
		id: String(item._id),
		postedAt: item.postedAt.toISOString(),
		title: item.title,
	}));
}

// JSON form of the sitemap for the web host, which builds its own sitemap
// files with its own origin. Published content only.
//   no query: every entry and publisher in one answer (older web hosts)
//   ?part=index: URL count of each part and the page size
//   ?part=<part>&page=<n>: one page of a part, SITEMAP_PAGE_SIZE URLs
//   ?part=news: published news of the last 48 hours (Google News)
//   ?part=news&page=<n>: one page of every published story's page URL
seo.get("/sitemap.json", async (c) => {
	const part = c.req.query("part");
	if (part === undefined) {
		const { entries, publishers } = await loadSitemapPaths();
		return c.json({ entries, publishers });
	}
	const headers = { "cache-control": SEO_CACHE_CONTROL };
	if (part === "index") {
		const counts = await loadSitemapCounts();
		return c.json({ pageSize: SITEMAP_PAGE_SIZE, counts }, 200, headers);
	}
	// Without a page, news is the Google News list (the web host's
	// news-sitemap.xml); with one, it is a paged part like the others.
	if (part === "news" && c.req.query("page") === undefined) {
		const items = await loadRecentNews(new Date());
		return c.json({ items }, 200, headers);
	}
	const page = parseSitemapPage(c.req.query("page"));
	if (!isSitemapPart(part) || page === null) {
		return c.json({ error: "Unknown sitemap part or page." }, 400);
	}
	const items = await loadSitemapPart(part, page);
	return c.json(
		{ part, page, pageSize: SITEMAP_PAGE_SIZE, items },
		200,
		headers
	);
});

seo.get("/sitemap.xml", async (c) => {
	const { entries, publishers } = await loadSitemapPaths();
	const base = serverSiteUrl();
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

Sitemap: ${serverSiteUrl()}/sitemap.xml
`)
);

seo.get("/news.xml", async (c) => {
	const { News } = await connectedDb();

	const items = await News.find({ status: "published" })
		.sort({ postedAt: -1 })
		.limit(50)
		.select("title summary sourceUrl sourceName postedAt")
		.lean();

	const base = serverSiteUrl();
	// The date of the newest story: a reader takes a new date as a change.
	const updated = (items[0]?.postedAt ?? new Date()).toISOString();
	const feedEntries = items
		.map(
			(n) => `  <entry>
    <title>${escapeXml(n.title)}</title>
    <link href="${escapeXml(withRef(n.sourceUrl))}"/>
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
  <updated>${updated}</updated>
${feedEntries}
</feed>`;

	return c.text(xml, 200, {
		"cache-control": SEO_CACHE_CONTROL,
		"content-type": "application/atom+xml; charset=utf-8",
	});
});

export { seo };
