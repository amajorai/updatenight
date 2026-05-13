import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const fetchNews = createServerFn({ method: "GET" })
	.inputValidator((data: { days?: number; page?: number }) => data)
	.handler(async ({ data: _data }) => {
		try {
			const { connectMongo, News } = await import("@updatenight/db");
			await connectMongo();
			const rawItems = await News.find({ status: "published" })
				.sort({ postedAt: -1 })
				.limit(500)
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const items = rawItems as any[];

			const groups: Record<
				string,
				{
					dateLabel: string;
					isoDate: string;
					items: typeof items;
				}
			> = {};

			for (const item of items) {
				const d = new Date(item.postedAt);
				const iso = d.toISOString().slice(0, 10);
				if (!groups[iso]) {
					groups[iso] = {
						isoDate: iso,
						dateLabel: d.toLocaleDateString("en-SG", {
							weekday: "long",
							month: "long",
							day: "numeric",
						}),
						items: [],
					};
				}
				groups[iso].items.push(item);
			}

			return Object.values(groups).map((g) => ({
				...g,
				items: g.items.map((n) => ({
					_id: n._id.toString(),
					title: n.title,
					summary: n.summary,
					sourceUrl: n.sourceUrl,
					sourceName: n.sourceName,
					postedAt: n.postedAt.toISOString(),
					topics: n.topics,
				})),
			}));
		} catch {
			return [];
		}
	});

export const Route = createFileRoute("/news")({
	loader: () => fetchNews({ data: {} }),
	head: () => ({
		meta: [
			{ title: "News Archive — Update Night" },
			{
				name: "description",
				content: "Everything shared so far — a full archive of AI dev news.",
			},
		],
	}),
	component: NewsPage,
});

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

function NewsPage() {
	const groups = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-2xl px-4 py-8">
			<div className="mb-8">
				<h1 className="mb-1 font-medium text-2xl text-foreground">News Archive</h1>
				<p className="font-medium text-2xl text-foreground/40">
					Everything shared so far, in reverse chronological order.
				</p>
			</div>

			{groups.length === 0 ? (
				<div className="py-16 text-center text-sm text-foreground/40">
					No news yet. Check back soon.
				</div>
			) : (
				<div className="space-y-10">
					{groups.map((group) => (
						<section key={group.isoDate}>
							<h2 className="mb-4 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								{group.dateLabel}
							</h2>
							<div className="space-y-0">
								{group.items.map((item, i) => (
									<div
										className={`py-4 ${i < group.items.length - 1 ? "border-border border-b" : ""}`}
										key={item._id}
									>
										<a
											className="group mb-1 block"
											href={appendRef(item.sourceUrl)}
											rel="noopener noreferrer"
											target="_blank"
										>
											<h3 className="font-medium text-sm text-foreground leading-snug transition-colors group-hover:text-[#F5C518]">
												{item.title}
											</h3>
										</a>
										<p className="mb-2 text-foreground/60 text-xs leading-relaxed">
											{item.summary}
										</p>
										<div className="flex items-center gap-2 text-foreground/35 text-xs">
											<span>{item.sourceName}</span>
											<span>·</span>
											<time className="tabular-nums" dateTime={item.postedAt}>
												{new Date(item.postedAt).toLocaleDateString("en-SG", {
													month: "short",
													day: "numeric",
												})}
											</time>
										</div>
									</div>
								))}
							</div>
						</section>
					))}
				</div>
			)}
		</div>
	);
}
