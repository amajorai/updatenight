import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const fetchAdminNews = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, News } = await import("@updatenight/db");
		await connectMongo();
		const items = await News.find({}).sort({ createdAt: -1 }).limit(100).lean();
		return items.map((n) => ({
			_id: n._id.toString(),
			title: n.title,
			status: n.status,
			sourceName: n.sourceName,
			postedAt: n.postedAt.toISOString(),
		}));
	} catch {
		return [];
	}
});

export const Route = createFileRoute("/admin/news")({
	loader: () => fetchAdminNews(),
	component: AdminNews,
});

function AdminNews() {
	const items = Route.useLoaderData();

	return (
		<div>
			<h1 className="mb-6 font-medium text-foreground text-xl">News</h1>
			<div className="space-y-1">
				{items.map((item) => (
					<div
						className="flex items-center gap-3 rounded bg-foreground/5 px-4 py-3 transition-colors hover:bg-foreground/8"
						key={item._id}
					>
						<span className="flex-1 truncate text-sm text-foreground">
							{item.title}
						</span>
						<span className="text-foreground/40 text-xs">
							{item.sourceName}
						</span>
						<span
							className={`shrink-0 rounded px-2 py-0.5 text-xs ${
								item.status === "published"
									? "bg-emerald-500/15 text-emerald-400"
									: "bg-foreground/10 text-foreground/50"
							}`}
						>
							{item.status}
						</span>
					</div>
				))}
				{items.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No news items.
					</div>
				)}
			</div>
		</div>
	);
}
