import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";

const fetchAdminEntries = createServerFn({ method: "GET" })
	.inputValidator((data: { status?: string }) => data)
	.handler(async ({ data }) => {
		try {
			const { connectMongo, Entry } = await import("@updatenight/db");
			await connectMongo();
			const filter = data.status ? { status: data.status } : {};
			const entries = await Entry.find(filter)
				.sort({ createdAt: -1 })
				.limit(100)
				.lean();
			return entries.map((e) => ({
				_id: e._id.toString(),
				kind: e.kind,
				slug: e.slug,
				name: e.name,
				status: e.status,
				pricing: e.pricing,
				categories: e.categories,
				createdAt: e.createdAt.toISOString(),
				publishedAt: e.publishedAt?.toISOString(),
			}));
		} catch {
			return [];
		}
	});

export const Route = createFileRoute("/admin/entries")({
	loader: () => fetchAdminEntries({ data: {} }),
	component: AdminEntries,
});

function statusClass(status: string) {
	if (status === "published") return "bg-emerald-500/15 text-emerald-400";
	if (status === "draft") return "bg-foreground/10 text-foreground/50";
	return "bg-red-500/15 text-red-400";
}

function AdminEntries() {
	const entries = Route.useLoaderData();
	const [filter, setFilter] = useState<string>("all");

	const filtered =
		filter === "all" ? entries : entries.filter((e) => e.status === filter);

	return (
		<div>
			<div className="mb-6 flex items-center justify-between">
				<h1 className="font-medium text-foreground text-xl">Entries</h1>
				<div className="flex gap-2">
					{["all", "draft", "published", "archived"].map((s) => (
						<button
							className={`rounded px-3 py-1.5 text-xs transition-colors ${filter === s ? "bg-[#F5C518] font-medium text-black" : "bg-foreground/8 text-foreground/60 hover:text-foreground"}`}
							key={s}
							onClick={() => setFilter(s)}
							type="button"
						>
							{s}
						</button>
					))}
				</div>
			</div>

			<div className="space-y-1">
				{filtered.map((entry) => (
					<div
						className="flex items-center gap-3 rounded bg-foreground/5 px-4 py-3 transition-colors hover:bg-foreground/8"
						key={entry._id}
					>
						<span className="w-12 shrink-0 text-foreground/40 text-xs">
							{entry.kind}
						</span>
						<span className="flex-1 truncate text-sm text-foreground">
							{entry.name}
						</span>
						<span className="hidden truncate font-mono text-foreground/40 text-xs sm:block">
							{entry.slug}
						</span>
						<span
							className={`shrink-0 rounded px-2 py-0.5 text-xs ${statusClass(entry.status)}`}
						>
							{entry.status}
						</span>
					</div>
				))}
				{filtered.length === 0 && (
					<div className="py-8 text-center text-sm text-foreground/40">
						No entries.
					</div>
				)}
			</div>
		</div>
	);
}
