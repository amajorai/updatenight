import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

const fetchEntry = createServerFn({ method: "GET" })
	.inputValidator(
		(data: { kind: "tool" | "skill" | "mcp"; slug: string }) => data,
	)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		const entry = await Entry.findOne({
			kind: data.kind,
			slug: data.slug,
			status: "published",
		}).lean();
		if (!entry) {
			return null;
		}
		return {
			_id: entry._id.toString(),
			kind: entry.kind,
			slug: entry.slug,
			name: entry.name,
			tagline: entry.tagline,
			description: entry.description,
			homepageUrl: entry.homepageUrl,
			repoUrl: entry.repoUrl,
			docsUrl: entry.docsUrl,
			installSnippet: entry.installSnippet,
			categories: entry.categories,
			tags: entry.tags,
			pricing: entry.pricing,
			pricingNotes: entry.pricingNotes,
			discountCode: entry.discountCode,
			discountValue: entry.discountValue,
			screenshots: entry.screenshots,
			ogImage: entry.ogImage,
			sponsored: entry.sponsored,
			featured: entry.featured,
			publishedAt: entry.publishedAt?.toISOString(),
		};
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

export const Route = createFileRoute("/skills/$slug")({
	loader: async ({ params }) => {
		const entry = await fetchEntry({
			data: { kind: "skill", slug: params.slug },
		});
		if (!entry) {
			throw notFound();
		}
		return entry;
	},
	head: ({ loaderData }) => ({
		meta: loaderData
			? [
					{ title: `${loaderData.name} — Update Night` },
					{ name: "description", content: loaderData.tagline },
					{ property: "og:title", content: loaderData.name },
					{ property: "og:description", content: loaderData.tagline },
				]
			: [],
		scripts: loaderData
			? [
					{
						type: "application/ld+json",
						children: JSON.stringify({
							"@context": "https://schema.org",
							"@type": "SoftwareApplication",
							name: loaderData.name,
							description: loaderData.tagline,
							url: `https://updatenight.com/skills/${loaderData.slug}`,
							applicationCategory: "DeveloperApplication",
						}),
					},
				]
			: [],
	}),
	component: EntryDetailPage,
	notFoundComponent: () => (
		<div className="container mx-auto max-w-4xl px-4 py-16 text-sm text-foreground/50">
			Skill not found.
		</div>
	),
});

function EntryDetailPage() {
	const entry = Route.useLoaderData();

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<div className="mb-8">
				<div className="mb-3 flex items-start gap-4">
					<div className="flex-1">
						<h1 className="mb-2 font-medium text-3xl text-foreground">
							{entry.name}
						</h1>
						<p className="text-base text-foreground/60 leading-relaxed">
							{entry.tagline}
						</p>
					</div>
				</div>
				<div className="mt-4 flex flex-wrap gap-3">
					<a
						className="inline-flex items-center gap-1.5 rounded bg-[#F5C518] px-4 py-2 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90"
						href={appendRef(entry.homepageUrl)}
						rel="noopener noreferrer"
						target="_blank"
					>
						Visit site
					</a>
					{entry.repoUrl && (
						<a
							className="inline-flex items-center gap-1.5 rounded bg-foreground/8 px-4 py-2 text-sm text-foreground/60 transition-colors hover:bg-foreground/15 hover:text-foreground"
							href={appendRef(entry.repoUrl)}
							rel="noopener noreferrer"
							target="_blank"
						>
							GitHub
						</a>
					)}
					{entry.docsUrl && (
						<a
							className="inline-flex items-center gap-1.5 rounded bg-foreground/8 px-4 py-2 text-sm text-foreground/60 transition-colors hover:bg-foreground/15 hover:text-foreground"
							href={appendRef(entry.docsUrl)}
							rel="noopener noreferrer"
							target="_blank"
						>
							Docs
						</a>
					)}
				</div>
			</div>

			{entry.installSnippet && (
				<div className="mb-6">
					<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
						Install
					</h2>
					<pre className="overflow-x-auto rounded-md bg-foreground/5 px-4 py-3 font-mono text-sm text-foreground/80">
						<code>{entry.installSnippet}</code>
					</pre>
				</div>
			)}

			{entry.description && (
				<div className="mb-6">
					<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
						About
					</h2>
					<p className="whitespace-pre-wrap text-sm text-foreground/70 leading-relaxed">
						{entry.description}
					</p>
				</div>
			)}

			{entry.categories.length > 0 && (
				<div className="mb-4">
					<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
						Categories
					</h2>
					<div className="flex flex-wrap gap-1.5">
						{entry.categories.map((cat) => (
							<span
								className="inline-flex items-center rounded bg-foreground/10 px-2 py-0.5 text-foreground/70 text-xs"
								key={cat}
							>
								{cat}
							</span>
						))}
					</div>
				</div>
			)}

			{(entry.discountCode || entry.pricingNotes) && (
				<div className="mt-6 rounded-md bg-[#F5C518]/8 p-4">
					{entry.pricingNotes && (
						<p className="mb-2 text-sm text-foreground/70">
							{entry.pricingNotes}
						</p>
					)}
					{entry.discountCode && (
						<p className="font-mono text-[#F5C518] text-sm">
							Code: <strong>{entry.discountCode}</strong>
							{entry.discountValue && (
								<span className="ml-2 text-foreground/50">
									({entry.discountValue})
								</span>
							)}
						</p>
					)}
				</div>
			)}
		</div>
	);
}
