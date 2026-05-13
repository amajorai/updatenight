import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { EntryCard } from "@updatenight/ui/components/entry-card";
import { Grid } from "@updatenight/ui/components/grid";

const fetchEntries = createServerFn({ method: "GET" })
	.inputValidator(
		(data: {
			kind: "tool" | "skill" | "mcp";
			category?: string;
			page?: number;
		}) => data,
	)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		const filter: Record<string, unknown> = {
			kind: data.kind,
			status: "published",
		};
		if (data.category) {
			filter.categories = data.category;
		}
		const limit = 24;
		const page = data.page ?? 1;
		const skip = (page - 1) * limit;
		const [leanItems, total] = await Promise.all([
			Entry.find(filter)
				.sort({ publishedAt: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Entry.countDocuments(filter),
		]);
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const rawItems = leanItems as any[];
		const items = rawItems.map((e) => ({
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
		return { items, total, page, limit, pages: Math.ceil(total / limit) };
	});

export const Route = createFileRoute("/tools/")({
	loader: () => fetchEntries({ data: { kind: "tool" } }),
	head: () => ({
		meta: [
			{ title: "AI Tools — Update Night" },
			{
				name: "description",
				content:
					"Browse the Update Night catalog of AI tools, agent frameworks, SDKs, and libraries.",
			},
		],
	}),
	component: ToolsPage,
});

function ToolsPage() {
	const { items } = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<div className="mb-6">
				<h1 className="mb-1 font-medium text-2xl text-foreground">AI Tools</h1>
				<p className="font-medium text-2xl text-foreground/40">
					Agent frameworks, SDKs, APIs, and libraries.
				</p>
			</div>
			{items.length === 0 ? (
				<div className="py-16 text-center text-sm text-foreground/40">
					No tools yet. Check back soon.
				</div>
			) : (
				<Grid cols={3}>
					{items.map((entry) => (
						<EntryCard entry={entry} key={entry._id} />
					))}
				</Grid>
			)}
		</div>
	);
}
