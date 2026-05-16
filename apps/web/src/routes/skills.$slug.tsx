import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { trackView } from "@/lib/track-view";

import { authMiddleware } from "@/middleware/auth";
import { buttonVariants } from "@updatenight/ui/components/button";
import { SaveButton } from "@updatenight/ui/components/save-button";
import { cn } from "@updatenight/ui/lib/utils";

const fetchEntry = createServerFn({ method: "GET" })
	.inputValidator(
		(data: { kind: "tool" | "skill" | "mcp"; slug: string }) => data,
	)
	.handler(async ({ data }) => {
		const { connectMongo, Entry } = await import("@updatenight/db");
		await connectMongo();
		const rawEntry = await Entry.findOne({
			kind: data.kind,
			slug: data.slug,
			status: "published",
		}).lean();
		if (!rawEntry) {
			return null;
		}
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const entry = rawEntry as any;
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
			body: entry.body ?? null,
			sponsored: entry.sponsored,
			featured: entry.featured,
			publishedAt: entry.publishedAt?.toISOString(),
		};
	});

const fetchSaveStatus = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.inputValidator((data: { entryId: string }) => data)
	.handler(async ({ data, context }) => {
		if (!context.session) return { saved: false, saveId: null };
		const { connectMongo, Save } = await import("@updatenight/db");
		await connectMongo();
		const rawSave = await Save.findOne({
			userId: context.session.user.id,
			entryId: data.entryId,
		}).lean();
		// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
		const save = rawSave as any;
		return { saved: !!save, saveId: save?._id?.toString() ?? null };
	});

const toggleSave = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.inputValidator(
		(data: {
			entryId: string;
			action: "save" | "unsave";
			saveId?: string;
		}) => data,
	)
	.handler(async ({ data, context }) => {
		if (!context.session) return { saved: false, saveId: null };
		const { connectMongo, Save } = await import("@updatenight/db");
		await connectMongo();
		if (data.action === "save") {
			try {
				const save = await Save.create({
					userId: context.session.user.id,
					entryId: data.entryId,
				});
				return { saved: true, saveId: save._id.toString() };
			} catch {
				const rawExisting = await Save.findOne({
					userId: context.session.user.id,
					entryId: data.entryId,
				}).lean();
				// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
				const existing = rawExisting as any;
				return { saved: true, saveId: existing?._id?.toString() ?? null };
			}
		} else {
			if (data.saveId) {
				await Save.findByIdAndDelete(data.saveId);
			} else {
				await Save.findOneAndDelete({
					userId: context.session.user.id,
					entryId: data.entryId,
				});
			}
			return { saved: false, saveId: null };
		}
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
		const saveStatus = await fetchSaveStatus({ data: { entryId: entry._id } });
		return { entry, ...saveStatus };
	},
	head: ({ loaderData }) => ({
		meta: loaderData
			? [
					{ title: `${loaderData.entry.name} — Update Night` },
					{ name: "description", content: loaderData.entry.tagline },
					{ property: "og:title", content: loaderData.entry.name },
					{ property: "og:description", content: loaderData.entry.tagline },
				]
			: [],
		scripts: loaderData
			? [
					{
						type: "application/ld+json",
						children: JSON.stringify({
							"@context": "https://schema.org",
							"@type": "SoftwareApplication",
							name: loaderData.entry.name,
							description: loaderData.entry.tagline,
							url: `https://updatenight.com/skills/${loaderData.entry.slug}`,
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
	const {
		entry,
		saved: initialSaved,
		saveId: initialSaveId,
	} = Route.useLoaderData();
	const [saved, setSaved] = useState(initialSaved);
	const [saveId, setSaveId] = useState<string | null>(initialSaveId);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		trackView({ data: { entryId: entry._id } });
	}, [entry._id]);

	const handleToggleSave = async () => {
		setSaving(true);
		try {
			const result = await toggleSave({
				data: {
					entryId: entry._id,
					action: saved ? "unsave" : "save",
					saveId: saveId ?? undefined,
				},
			});
			setSaved(result.saved);
			setSaveId(result.saveId);
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<div className="mb-8">
				<div className="mb-3 flex items-start gap-4">
					<div className="flex-1">
						<h1 className="mb-2 font-medium text-3xl text-foreground">
							{entry.name}
						</h1>
						<p className="font-medium text-3xl text-foreground/40 leading-relaxed">
							{entry.tagline}
						</p>
					</div>
				</div>
				<div className="mt-4 flex flex-wrap gap-3">
					<a
						className={cn(buttonVariants({ variant: "default", size: "sm" }), "rounded")}
						href={appendRef(entry.homepageUrl)}
						rel="noopener noreferrer"
						target="_blank"
					>
						Visit site
					</a>
					<SaveButton
						className="rounded"
						loading={saving}
						onToggle={handleToggleSave}
						saved={saved}
					/>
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

			{(entry.ogImage || (entry.screenshots && entry.screenshots.length > 0)) && (
				<div className="mb-8 space-y-3">
					{entry.ogImage && (
						<div className="overflow-hidden rounded-lg">
							<img
								alt={entry.name}
								className="w-full object-cover"
								src={entry.ogImage}
							/>
						</div>
					)}
					{entry.screenshots && entry.screenshots.length > 0 && (
						<div className="overflow-hidden rounded-lg">
							<img
								alt={`${entry.name} screenshot`}
								className="w-full object-cover"
								src={entry.screenshots[0]}
							/>
						</div>
					)}
				</div>
			)}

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

			{entry.body && (
				<div className="mb-6 space-y-5">
					{entry.body.overview && (
						<div>
							<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								Overview
							</h2>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{entry.body.overview}
							</p>
						</div>
					)}
					{entry.body.useCases && (
						<div>
							<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								Use Cases
							</h2>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{entry.body.useCases}
							</p>
						</div>
					)}
					{entry.body.keyFeatures && entry.body.keyFeatures.length > 0 && (
						<div>
							<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								Key Features
							</h2>
							<ul className="space-y-1">
								{entry.body.keyFeatures.map((f: string) => (
									<li className="flex gap-2 text-sm text-foreground/70" key={f}>
										<span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5C518]" />
										{f}
									</li>
								))}
							</ul>
						</div>
					)}
					{entry.body.limitations && (
						<div>
							<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								Limitations
							</h2>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{entry.body.limitations}
							</p>
						</div>
					)}
					{entry.body.gettingStarted && (
						<div>
							<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
								Getting Started
							</h2>
							<p className="text-sm text-foreground/70 leading-relaxed">
								{entry.body.gettingStarted}
							</p>
						</div>
					)}
				</div>
			)}

			{entry.categories.length > 0 && (
				<div className="mb-4">
					<h2 className="mb-2 font-medium text-foreground/40 text-xs uppercase tracking-wider">
						Categories
					</h2>
					<div className="flex flex-wrap gap-1.5">
						{entry.categories.map((cat: string) => (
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
