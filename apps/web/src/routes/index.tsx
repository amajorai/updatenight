import { useEffect, useState } from "react";

import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight } from "lucide-react";

const fetchHomeData = createServerFn({ method: "GET" }).handler(async () => {
	try {
		const { connectMongo, Entry, News } = await import("@updatenight/db");
		await connectMongo();
		const [rawTools, rawSkills, rawMcp, rawNews] =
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
					.limit(6)
					.lean(),
			]);
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const [latestTools, latestSkills, latestMcp, latestNews] = [rawTools as any[], rawSkills as any[], rawMcp as any[], rawNews as any[]];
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

function HeroCarousel({ items }: { items: EntryPreview[] }) {
	const [current, setCurrent] = useState(0);

	useEffect(() => {
		if (items.length <= 1) return;
		const t = setInterval(
			() => setCurrent((i) => (i + 1) % items.length),
			5000,
		);
		return () => clearInterval(t);
	}, [items.length]);

	if (!items.length) {
		return (
			<div className="mb-8 flex aspect-[3/1] items-end overflow-hidden rounded-xl bg-gradient-to-br from-[#F5C518]/10 to-foreground/5 p-6">
				<div>
					<div className="mb-1 inline-block rounded bg-[#F5C518]/10 px-2 py-0.5 text-[#F5C518] text-xs">
						The AI dev tool catalog
					</div>
					<h1 className="mt-2 font-semibold text-3xl tracking-tight text-foreground">
						Find it. Remember it. Build with it.
					</h1>
					<p className="mt-1 text-sm text-foreground/50">
						AI tools, agent frameworks, SDKs, skills, and MCP servers.
					</p>
				</div>
			</div>
		);
	}

	const item = items[current];

	return (
		<div className="relative mb-8 aspect-[3/1] overflow-hidden rounded-xl bg-foreground/5">
			<Link params={{ slug: item.slug }} to={`/${item.kind}s/$slug` as "/tools/$slug"}>
				{item.ogImage ? (
					<img
						alt={item.name}
						className="absolute inset-0 h-full w-full object-cover"
						src={item.ogImage}
					/>
				) : (
					<div className="absolute inset-0 bg-gradient-to-br from-[#F5C518]/15 to-foreground/5" />
				)}
				<div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
				<div className="absolute bottom-0 left-0 p-6">
					<span className="inline-block rounded bg-[#F5C518] px-2 py-0.5 font-medium text-black text-xs capitalize">
						{item.kind}
					</span>
					<h2 className="mt-2 font-medium text-2xl text-white">{item.name}</h2>
					<p className="mt-1 max-w-md text-sm text-white/70 line-clamp-1">
						{item.tagline}
					</p>
				</div>
			</Link>
			{items.length > 1 && (
				<>
					<button
						aria-label="Previous slide"
						className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white transition-colors hover:bg-black/60"
						onClick={() =>
							setCurrent((i) => (i - 1 + items.length) % items.length)
						}
					>
						<ChevronLeft className="h-4 w-4" />
					</button>
					<button
						aria-label="Next slide"
						className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white transition-colors hover:bg-black/60"
						onClick={() => setCurrent((i) => (i + 1) % items.length)}
					>
						<ChevronRight className="h-4 w-4" />
					</button>
					<div className="absolute bottom-4 right-5 flex gap-1.5">
						{items.map((_, i) => (
							<button
								aria-label={`Go to slide ${i + 1}`}
								className={`rounded-full transition-all ${
									i === current
										? "w-4 bg-[#F5C518]"
										: "w-1.5 bg-white/40 hover:bg-white/60"
								} h-1.5`}
								key={i}
								onClick={() => setCurrent(i)}
							/>
						))}
					</div>
				</>
			)}
		</div>
	);
}

function EntryCard({ entry }: { entry: EntryPreview }) {
	return (
		<Link
			className="group w-44 flex-shrink-0"
			params={{ slug: entry.slug }}
			to={`/${entry.kind}s/$slug` as "/tools/$slug"}
		>
			<div className="mb-2 aspect-video overflow-hidden rounded-lg bg-foreground/5">
				{entry.ogImage ? (
					<img
						alt={entry.name}
						className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
						src={entry.ogImage}
					/>
				) : (
					<div className="flex h-full w-full items-center justify-center font-bold text-3xl text-foreground/10">
						{entry.name[0]}
					</div>
				)}
			</div>
			<div className="truncate font-medium text-sm text-foreground transition-colors group-hover:text-[#F5C518]">
				{entry.name}
			</div>
			<div className="mt-0.5 line-clamp-1 text-foreground/50 text-xs">
				{entry.tagline}
			</div>
		</Link>
	);
}

function CategoryRow({
	title,
	entries,
	href,
}: {
	title: string;
	entries: EntryPreview[];
	href: string;
}) {
	if (!entries.length) return null;
	return (
		<section className="mb-10">
			<div className="mb-4 flex items-center justify-between">
				<h2 className="font-medium text-base text-foreground">{title}</h2>
				<Link
					className="text-[#F5C518] text-xs hover:underline"
					to={href as "/tools"}
				>
					View all →
				</Link>
			</div>
			<div
				className="flex gap-4 overflow-x-auto pb-3"
				style={{ scrollbarWidth: "none" }}
			>
				{entries.map((e) => (
					<EntryCard entry={e} key={e._id} />
				))}
			</div>
		</section>
	);
}

function HomePage() {
	const { tools, skills, mcp, news } = Route.useLoaderData();

	const allEntries = [...tools, ...skills, ...mcp];
	const featured = allEntries.filter((e) => e.featured && e.ogImage).slice(0, 6);
	const carouselItems =
		featured.length > 0
			? featured
			: allEntries.filter((e) => e.ogImage).slice(0, 5);

	return (
		<div className="container mx-auto max-w-6xl px-4 py-8">
			<HeroCarousel items={carouselItems} />

			{/* Recent news */}
			{news.length > 0 && (
				<section className="mb-10">
					<div className="mb-4 flex items-center justify-between">
						<h2 className="font-medium text-base text-foreground">
							Recent News
						</h2>
						<Link
							className="text-[#F5C518] text-xs hover:underline"
							to="/news"
						>
							All news →
						</Link>
					</div>
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						{news.map((item) => (
							<a
								className="group rounded-lg border border-border/50 bg-foreground/3 p-4 transition-colors hover:border-[#F5C518]/30 hover:bg-foreground/6"
								href={appendRef(item.sourceUrl)}
								key={item._id}
								rel="noopener noreferrer"
								target="_blank"
							>
								<h3 className="mb-1.5 font-medium text-sm text-foreground leading-snug transition-colors group-hover:text-[#F5C518] line-clamp-2">
									{item.title}
								</h3>
								<p className="mb-3 text-foreground/55 text-xs leading-relaxed line-clamp-2">
									{item.summary}
								</p>
								<div className="flex items-center gap-2 text-foreground/35 text-xs">
									<span>{item.sourceName}</span>
									<span>·</span>
									<time dateTime={item.postedAt}>
										{new Date(item.postedAt).toLocaleDateString("en-SG", {
											month: "short",
											day: "numeric",
										})}
									</time>
								</div>
							</a>
						))}
					</div>
				</section>
			)}

			<CategoryRow entries={tools} href="/tools" title="AI Tools" />
			<CategoryRow entries={skills} href="/skills" title="Agent Skills" />
			<CategoryRow entries={mcp} href="/mcp" title="MCP Servers" />

			{/* Newsletter CTA */}
			<section className="mt-4 rounded-xl bg-foreground/5 p-8 text-center">
				<h2 className="mb-1 font-semibold text-xl tracking-tight">Weekly digest, no noise</h2>
				<p className="mb-6 text-sm text-foreground/50">
					What matters in AI dev tools, every week. Plain English.
				</p>
				<form
					className="mx-auto flex max-w-sm flex-col items-center gap-2 sm:flex-row"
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
						className="w-full flex-1 rounded-lg bg-foreground/8 px-4 py-2.5 text-sm text-foreground placeholder:text-foreground/40 focus:outline-none focus:ring-1 focus:ring-[#F5C518]/60"
						name="email"
						placeholder="your@email.com"
						required
						type="email"
					/>
					<button
						className="w-full rounded-lg bg-[#F5C518] px-4 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90 sm:w-auto"
						type="submit"
					>
						Subscribe
					</button>
				</form>
			</section>

			<section className="mt-8 text-center">
				<p className="mb-2 text-sm text-foreground/50">
					Unlimited semantic search, personal library, and more from{" "}
					<span className="tabular-nums text-foreground">S$0.27/day</span>.
				</p>
				<Link
					className="text-[#F5C518] text-sm hover:underline"
					to="/pricing"
				>
					See all plans
				</Link>
			</section>
		</div>
	);
}
