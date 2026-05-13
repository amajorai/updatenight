import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const fetchHomeData = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, Entry, News } = await import("@updatenight/db");
		await connectMongo();
		const [latestTools, latestSkills, latestMcp, latestNews] =
			await Promise.all([
				Entry.find({ kind: "tool", status: "published" })
					.sort({ publishedAt: -1 })
					.limit(12)
					.lean(),
				Entry.find({ kind: "skill", status: "published" })
					.sort({ publishedAt: -1 })
					.limit(12)
					.lean(),
				Entry.find({ kind: "mcp", status: "published" })
					.sort({ publishedAt: -1 })
					.limit(12)
					.lean(),
				News.find({ status: "published" })
					.sort({ postedAt: -1 })
					.limit(5)
					.lean(),
			]);
		return {
			tools: latestTools.map((e) => ({
				_id: e._id.toString(),
				kind: "tool" as const,
				slug: e.slug,
				name: e.name,
				tagline: e.tagline,
				pricing: e.pricing,
				categories: e.categories,
				ogImage: e.ogImage,
				sponsored: e.sponsored,
				featured: e.featured,
			})),
			skills: latestSkills.map((e) => ({
				_id: e._id.toString(),
				kind: "skill" as const,
				slug: e.slug,
				name: e.name,
				tagline: e.tagline,
				pricing: e.pricing,
				categories: e.categories,
				ogImage: e.ogImage,
				sponsored: e.sponsored,
				featured: e.featured,
			})),
			mcp: latestMcp.map((e) => ({
				_id: e._id.toString(),
				kind: "mcp" as const,
				slug: e.slug,
				name: e.name,
				tagline: e.tagline,
				pricing: e.pricing,
				categories: e.categories,
				ogImage: e.ogImage,
				sponsored: e.sponsored,
				featured: e.featured,
			})),
			news: latestNews.map((n) => ({
				_id: n._id.toString(),
				title: n.title,
				summary: n.summary,
				sourceUrl: n.sourceUrl,
				sourceName: n.sourceName,
				postedAt: n.postedAt.toISOString(),
			})),
		};
	} catch {
		return { tools: [], skills: [], mcp: [], news: [] };
	}
});

export const Route = createFileRoute("/")({
	loader: () => fetchHomeData(),
	head: () => ({
		meta: [
			{ title: "Update Night — AI dev tool catalog" },
			{
				name: "description",
				content:
					"The calmest way to find, remember, and rediscover AI dev tools. A searchable catalog of tools, agent frameworks, SDKs, skills, and MCP servers.",
			},
		],
	}),
	component: HomePage,
});

type EntryPreview = {
	_id: string;
	kind: "tool" | "skill" | "mcp";
	slug: string;
	name: string;
	tagline: string;
	pricing: string;
	categories: string[];
	ogImage?: string;
	sponsored: boolean;
	featured: boolean;
};

function appendRef(url: string): string {
	try {
		const u = new URL(url);
		u.searchParams.set("ref", "updatenight");
		return u.toString();
	} catch {
		return url;
	}
}

function MiniEntryCard({ entry }: { entry: EntryPreview }) {
	return (
		<Link
			className="group block rounded-md bg-foreground/5 p-3 transition-colors hover:bg-foreground/8"
			params={{ slug: entry.slug }}
			to={`/${entry.kind}s/$slug` as "/tools/$slug"}
		>
			<div className="mb-1 truncate font-medium text-sm text-foreground transition-colors group-hover:text-[#F5C518]">
				{entry.name}
			</div>
			<div className="line-clamp-2 text-foreground/50 text-xs leading-relaxed">
				{entry.tagline}
			</div>
		</Link>
	);
}

function CatalogRail({
	title,
	entries,
	href,
}: {
	title: string;
	entries: EntryPreview[];
	href: string;
}) {
	if (entries.length === 0) {
		return null;
	}
	return (
		<section className="mb-12">
			<div className="mb-4 flex items-center justify-between">
				<h2 className="font-medium text-base text-foreground">{title}</h2>
				<Link
					className="text-[#F5C518] text-xs hover:underline"
					to={href as "/tools"}
				>
					View all
				</Link>
			</div>
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
				{entries.slice(0, 8).map((entry) => (
					<MiniEntryCard entry={entry} key={entry._id} />
				))}
			</div>
		</section>
	);
}

function HomePage() {
	const { tools, skills, mcp, news } = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-6xl px-4 py-12">
			{/* Hero */}
			<section className="mx-auto mb-16 max-w-2xl text-center">
				<div className="mb-6 inline-block rounded bg-[#F5C518]/10 px-3 py-1 font-medium text-[#F5C518] text-xs">
					The AI dev tool catalog
				</div>
				<h1 className="mb-4 font-medium text-4xl text-foreground leading-tight sm:text-5xl">
					Find it. Remember it. Build with it.
				</h1>
				<p className="mb-8 text-base text-foreground/60 leading-relaxed">
					A searchable catalog of AI dev tools, agent frameworks, SDKs, skills,
					and MCP servers. Free to browse. No account needed.
				</p>
				<div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
					<Link
						className="inline-flex items-center gap-2 rounded bg-[#F5C518] px-5 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90"
						to="/tools"
					>
						Browse the catalog
					</Link>
					<a
						className="inline-flex items-center gap-2 rounded bg-foreground/8 px-5 py-2.5 text-sm text-foreground transition-colors hover:bg-foreground/15"
						href="https://updatenight.com/newsletter?ref=updatenight"
						rel="noopener noreferrer"
						target="_blank"
					>
						Subscribe to newsletter
					</a>
				</div>
			</section>

			{/* News strip */}
			{news.length > 0 && (
				<section className="mb-12">
					<div className="mb-3 flex items-center justify-between">
						<h2 className="font-medium text-base text-foreground">
							Latest news
						</h2>
						<Link className="text-[#F5C518] text-xs hover:underline" to="/news">
							All news
						</Link>
					</div>
					<div className="space-y-2">
						{news.map((item) => (
							<a
								className="group block rounded-md bg-foreground/5 px-4 py-3 transition-colors hover:bg-foreground/8"
								href={appendRef(item.sourceUrl)}
								key={item._id}
								rel="noopener noreferrer"
								target="_blank"
							>
								<span className="text-sm text-foreground transition-colors group-hover:text-[#F5C518]">
									{item.title}
								</span>
								<span className="ml-2 text-foreground/40 text-xs">
									{item.sourceName}
								</span>
							</a>
						))}
					</div>
				</section>
			)}

			{/* Catalog rails */}
			<CatalogRail entries={tools} href="/tools" title="AI Tools" />
			<CatalogRail entries={skills} href="/skills" title="Agent Skills" />
			<CatalogRail entries={mcp} href="/mcp" title="MCP Servers" />

			{/* Newsletter CTA */}
			<section className="mt-12 rounded-md bg-foreground/5 p-8 text-center">
				<h2 className="mb-2 font-medium text-foreground text-xl">
					Weekly digest, no noise
				</h2>
				<p className="mb-6 text-sm text-foreground/60">
					What matters in AI dev tools, every week. Plain English.
				</p>
				<form
					className="mx-auto flex max-w-sm flex-col items-center justify-center gap-2 sm:flex-row"
					onSubmit={(e) => {
						e.preventDefault();
						const fd = new FormData(e.currentTarget);
						const email = fd.get("email") as string;
						fetch("/api/waitlist", {
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ email }),
						});
					}}
				>
					<input
						className="w-full flex-1 rounded bg-foreground/8 px-4 py-2.5 text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-1 focus:ring-[#F5C518]/60"
						name="email"
						placeholder="your@email.com"
						required
						type="email"
					/>
					<button
						className="w-full rounded bg-[#F5C518] px-4 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90 sm:w-auto"
						type="submit"
					>
						Subscribe
					</button>
				</form>
			</section>

			{/* Pricing strip */}
			<section className="mt-12 text-center">
				<p className="mb-2 text-sm text-foreground/50">
					Unlimited semantic search, personal library, and more from{" "}
					<span className="text-foreground tabular-nums">S$0.27/day</span>.
				</p>
				<Link className="text-[#F5C518] text-sm hover:underline" to="/pricing">
					See all plans
				</Link>
			</section>
		</div>
	);
}
