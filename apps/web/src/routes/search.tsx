import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { Grid } from "@updatenight/ui/components/grid";
import { SearchBox } from "@updatenight/ui/components/search-box";
import { UpgradeCard } from "@updatenight/ui/components/upgrade-card";

type SearchEntry = {
	_id: string;
	kind: "tool" | "skill" | "mcp";
	slug: string;
	name: string;
	tagline: string;
	pricing: "free" | "freemium" | "paid" | "open-source" | "unknown";
	categories: string[];
	ogImage?: string;
	sponsored: boolean;
	featured: boolean;
};

const doSearch = createServerFn({ method: "GET" })
	.inputValidator((data: { q: string; kind?: string }) => data)
	.handler(async ({ data }) => {
		if (!data.q.trim()) {
			return { items: [] as SearchEntry[], blurred: false, query: "" };
		}
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();

			// Lexical fallback — semantic search requires @updatenight/ai wired separately.
			const filter: Record<string, unknown> = {
				status: "published",
				$text: { $search: data.q },
			};
			if (data.kind) {
				filter.kind = data.kind;
			}

			const leanItems = await Entry.find(filter)
				.sort({ score: { $meta: "textScore" } })
				.limit(24)
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const rawItems = leanItems as any[];

			const items: SearchEntry[] = rawItems.map((e) => ({
				_id: e._id.toString(),
				kind: e.kind as "tool" | "skill" | "mcp",
				slug: e.slug,
				name: e.name,
				tagline: e.tagline,
				pricing: e.pricing as
					| "free"
					| "freemium"
					| "paid"
					| "open-source"
					| "unknown",
				categories: e.categories,
				ogImage: e.ogImage,
				sponsored: e.sponsored,
				featured: e.featured,
			}));

			return { items, blurred: false, query: data.q };
		} catch {
			return { items: [] as SearchEntry[], blurred: false, query: data.q };
		}
	});

export const Route = createFileRoute("/search")({
	validateSearch: (s: Record<string, unknown>) => ({
		q: (s.q as string) ?? "",
	}),
	loaderDeps: ({ search }) => ({ q: search.q }),
	loader: ({ deps }) =>
		deps.q
			? doSearch({ data: { q: deps.q } })
			: Promise.resolve({
					items: [] as SearchEntry[],
					blurred: false,
					query: "",
				}),
	head: ({ loaderData }) => ({
		meta: [
			{
				title: loaderData?.query
					? `"${loaderData.query}" — Update Night Search`
					: "Search — Update Night",
			},
		],
	}),
	component: SearchPage,
});

function renderResults({
	blurred,
	items,
	query,
	onUpgrade,
}: {
	blurred: boolean;
	items: SearchEntry[];
	query: string;
	onUpgrade: () => void;
}) {
	if (blurred) {
		return (
			<UpgradeCard
				matchCount={items.length}
				onUpgrade={onUpgrade}
				resetTime="00:00"
			/>
		);
	}
	if (items.length > 0) {
		return (
			<Grid cols={3}>
				{items.map((entry) => (
					<EntryCard entry={entry} key={entry._id} />
				))}
			</Grid>
		);
	}
	if (query) {
		return (
			<div className="py-16 text-center text-sm text-foreground/40">
				No results for &quot;{query}&quot;. Try different keywords.
			</div>
		);
	}
	return (
		<div className="py-16 text-center text-sm text-foreground/40">
			Enter a search term above.
		</div>
	);
}

function SearchPage() {
	const { items, blurred, query } = Route.useLoaderData();
	const navigate = useNavigate();

	function handleSearch(q: string) {
		navigate({ to: "/search", search: { q } });
	}

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<div className="mb-8 max-w-xl">
				<SearchBox className="mb-4" onSearch={handleSearch} />
				{query && (
					<p className="text-foreground/40 text-xs">
						{items.length} result{items.length === 1 ? "" : "s"} for{" "}
						<span className="text-foreground/70">&quot;{query}&quot;</span>
					</p>
				)}
			</div>

			{renderResults({
				blurred,
				items,
				query,
				onUpgrade: () => navigate({ to: "/pricing" }),
			})}
		</div>
	);
}
