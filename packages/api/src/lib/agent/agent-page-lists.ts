import { CATALOG_ENTRY_KINDS, type CatalogEntryKind } from "@updatenight/types";
import { LISTED } from "../../routes/community-visibility.ts";
import { THREAD_STARTS } from "../community-threads.ts";
import { componentMixPipeline } from "../component-mix.ts";
import { connectedDb } from "../connected-db.ts";
import {
	buildEntryListFilter,
	buildEntryListPage,
	entryListSort,
} from "../entry-list-query.ts";
import { originFilter } from "../item-origin.ts";
import { notReported, reportedPostIds } from "../reported-posts.ts";
import type { PageTarget } from "./agent-page-path.ts";
import {
	LIST_FIELDS,
	LIST_ITEMS,
	listItem,
	type PageReader,
	type PageRow,
	REPLIES,
} from "./agent-page-records.ts";
import { searchCatalog } from "./agent-read-tools.ts";
import {
	newsItem,
	postItem,
	searchNews,
	searchPosts,
} from "./agent-site-tools.ts";

/** The rows a list page shows, for the chat: public ones only. */

/** How many rows a page of the web lists has, so page 2 starts where it does. */
const DIRECTORY_PAGE = 48;
const NEWS_PAGE = 53;

const catalogKind = (kind: string | undefined): CatalogEntryKind | undefined =>
	CATALOG_ENTRY_KINDS.find((known) => known === kind);

export async function directoryContent(
	target: Extract<PageTarget, { kind: "directory" }>
): Promise<PageRow> {
	const { Entry } = await connectedDb();
	const kind = catalogKind(target.entryKind);
	const { skip } = buildEntryListPage({
		limit: DIRECTORY_PAGE,
		page: target.page,
	});
	const rows = (await Entry.find(
		buildEntryListFilter({
			category: target.category,
			hideComponents: true,
			kind,
			q: target.query,
		}),
		LIST_FIELDS
	)
		.sort(entryListSort(target.sort, kind, { q: target.query }))
		.skip(skip)
		.limit(LIST_ITEMS)
		.lean()) as PageRow[];
	return {
		filters: {
			category: target.category ?? null,
			kind: kind ?? "all",
			page: target.page,
			query: target.query ?? null,
			sort: target.sort,
		},
		items: rows.map(listItem),
	};
}

/** Every component in one list, in turns between the libraries by default. */
export async function componentsContent(
	target: Extract<PageTarget, { kind: "components" }>
): Promise<PageRow> {
	const { Entry } = await connectedDb();
	const kind = "component";
	const { page, query, sort } = target;
	const filter = buildEntryListFilter({ kind, q: query });
	const { skip } = buildEntryListPage({ limit: DIRECTORY_PAGE, page });
	let rows: PageRow[] = [];
	if (sort === "mix") {
		const order = (await Entry.aggregate(
			componentMixPipeline(filter, { limit: LIST_ITEMS, skip })
		)) as { _id: unknown }[];
		const found = (await Entry.find(
			{ _id: { $in: order.map((row) => row._id) } },
			LIST_FIELDS
		).lean()) as PageRow[];
		const byId = new Map(found.map((row) => [String(row._id), row]));
		for (const { _id } of order) {
			const row = byId.get(String(_id));
			if (row) {
				rows.push(row);
			}
		}
	} else {
		rows = (await Entry.find(filter, LIST_FIELDS)
			.sort(entryListSort(sort, kind, { q: query }))
			.skip(skip)
			.limit(LIST_ITEMS)
			.lean()) as PageRow[];
	}
	return {
		filters: { kind, page, query: query ?? null, sort },
		items: rows.map(listItem),
	};
}

export async function newsListContent(
	target: Extract<PageTarget, { kind: "newsList" }>
): Promise<PageRow> {
	const { News } = await connectedDb();
	const rows = (await News.find(
		{
			status: "published",
			...(target.category ? { category: target.category } : {}),
			...originFilter(target.origin),
		},
		{ _id: 1, postedAt: 1, sourceName: 1, title: 1 }
	)
		.sort({ postedAt: -1 })
		.skip((target.page - 1) * NEWS_PAGE)
		.limit(LIST_ITEMS)
		.lean()) as PageRow[];
	return {
		filters: {
			category: target.category ?? null,
			origin: target.origin ?? "all",
			page: target.page,
		},
		items: rows.map((row) => {
			const { path, postedAt, source, title } = newsItem(
				row as { _id: unknown }
			);
			return { path, postedAt, source, title };
		}),
	};
}

export async function feedContent(reader: PageReader): Promise<PageRow> {
	const { CommunityPost } = await connectedDb();
	const [posts, news] = await Promise.all([
		CommunityPost.find(
			{
				...LISTED,
				...THREAD_STARTS,
				...notReported(await reportedPostIds(reader.id)),
			},
			{ _id: 1, authorHandle: 1, authorName: 1, body: 1, createdAt: 1 }
		)
			.sort({ createdAt: -1 })
			.limit(REPLIES)
			.lean(),
		searchNews({}),
	]);
	return {
		items: (posts as { _id: unknown }[]).map(postItem),
		news: news.map(({ path, title }) => ({ path, title })),
		note: "The newest posts and stories. The reader's own feed can be in another order.",
	};
}

export async function searchContent(
	reader: PageReader,
	target: Extract<PageTarget, { kind: "search" }>
): Promise<PageRow> {
	const { query } = target;
	if (query.length < 2) {
		return { filters: { kind: target.entryKind ?? "all", query }, items: [] };
	}
	const [items, news, posts] = await Promise.all([
		searchCatalog({ kind: catalogKind(target.entryKind), query }),
		target.entryKind ? [] : searchNews({ query }),
		target.entryKind ? [] : searchPosts(reader.id, { query }),
	]);
	return {
		filters: { kind: target.entryKind ?? "all", query },
		items,
		news: news.map(({ path, title }) => ({ path, title })),
		posts,
	};
}
