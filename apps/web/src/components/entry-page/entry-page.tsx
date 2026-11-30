import { GithubMark } from "@updatenight/icons/github";
import {
	EntryLogoTile,
	githubRepoFromImage,
	RepoTile,
} from "@updatenight/ui/components/entry-card-media";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { ImageCarousel } from "@/src/components/image-carousel";
import type { EntryDetail } from "@/src/lib/fetch-entry-detail";
import { withRef } from "@/src/lib/news";

const KIND_COPY = {
	tool: { label: "Tools", path: "/tools" },
	skill: { label: "Agent skills", path: "/skills" },
	mcp: { label: "MCP servers", path: "/mcp" },
} as const;

const PRICING_LABEL: Record<string, string> = {
	free: "Free",
	freemium: "Free plan",
	paid: "Paid",
	"open-source": "Open source",
};

const MONTH = new Intl.DateTimeFormat("en-US", {
	month: "short",
	year: "numeric",
});

function formatCount(count: number): string {
	if (count >= 1000) {
		return `${(count / 1000).toFixed(count >= 10_000 ? 0 : 1)}k`;
	}
	return String(count);
}

const SECTIONS = [
	["overview", "Overview"],
	["useCases", "Use cases"],
	["limitations", "Limitations"],
	["gettingStarted", "Getting started"],
] as const;

function Prose({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section>
			<h2 className="mb-2.5 font-medium text-[15px] text-foreground tracking-[-0.01em]">
				{title}
			</h2>
			<div className="text-[15.5px] text-foreground/70 leading-[1.7]">
				{children}
			</div>
		</section>
	);
}

function Facts({ entry }: { entry: EntryDetail }) {
	const rows: [string, ReactNode][] = [];
	if (entry.brand) {
		rows.push([
			"Publisher",
			<Link
				className="hover:underline"
				href={`/publishers/${entry.brand.slug}`}
				key="p"
			>
				{entry.brand.name}
			</Link>,
		]);
	}
	const pricing = PRICING_LABEL[entry.pricing];
	if (pricing) {
		rows.push(["Pricing", pricing]);
	}
	if (entry.priceEstimate) {
		rows.push(["Cost", entry.priceEstimate]);
	}
	if (entry.publishedAt) {
		rows.push(["Added", MONTH.format(new Date(entry.publishedAt))]);
	}
	if (entry.updatedAt) {
		rows.push(["Updated", MONTH.format(new Date(entry.updatedAt))]);
	}
	if (entry.viewCount) {
		rows.push(["Views", formatCount(entry.viewCount)]);
	}
	return (
		<dl className="divide-y divide-border rounded-2xl border border-border text-[14px]">
			{rows.map(([label, value]) => (
				<div className="flex justify-between gap-4 px-4 py-3" key={label}>
					<dt className="text-foreground/50">{label}</dt>
					<dd className="truncate text-right text-foreground">{value}</dd>
				</div>
			))}
		</dl>
	);
}

/** Picture area: real screenshots in a frame, or the repo tile for GitHub-only. */
function Showcase({ entry }: { entry: EntryDetail }) {
	const all = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...(entry.screenshots ?? []),
	];
	const real = all.filter((src) => !githubRepoFromImage(src));
	const repo = all.map((src) => githubRepoFromImage(src)).find(Boolean);
	if (real.length === 0 && !repo) {
		return null;
	}
	return (
		<div className="rounded-3xl bg-frame p-3 sm:p-8 lg:p-12">
			{real.length > 0 ? (
				<div className="overflow-hidden rounded-xl shadow-[0_1px_2px_rgb(0_0_0/0.06),0_24px_48px_-20px_rgb(0_0_0/0.35)] ring-1 ring-black/[0.05] dark:ring-white/[0.07]">
					<ImageCarousel images={real} name={entry.name} />
				</div>
			) : (
				repo && (
					<div className="aspect-[16/8] overflow-hidden rounded-xl">
						<RepoTile name={entry.name} repo={repo} />
					</div>
				)
			)}
		</div>
	);
}

/**
 * The page for one tool, skill or MCP server: name and actions on top, the
 * pictures in a big frame, then the write-up beside a short fact sheet.
 */
export function EntryPage({
	entry,
	kind,
	actions,
}: {
	entry: EntryDetail;
	kind: keyof typeof KIND_COPY;
	actions?: ReactNode;
}) {
	const copy = KIND_COPY[kind];
	const body = entry.body ?? {};
	return (
		<div className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-20 sm:px-8 sm:pt-10">
			<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/45">
				<Link className="hover:text-foreground" href={copy.path}>
					{copy.label}
				</Link>
				{entry.categories[0] && (
					<>
						<span aria-hidden="true" className="mx-2 text-foreground/25">
							/
						</span>
						<Link
							className="hover:text-foreground"
							href={`${copy.path}?category=${encodeURIComponent(entry.categories[0])}`}
						>
							{entry.categories[0]}
						</Link>
					</>
				)}
			</nav>

			<header className="mt-6 mb-8 flex flex-col gap-6 sm:mb-10 lg:flex-row lg:items-end lg:justify-between">
				<div className="flex min-w-0 items-start gap-5">
					{(entry.brand?.logo || githubRepoFromImage(entry.ogImage)) && (
						<EntryLogoTile
							className="size-16 rounded-[18px] sm:size-[72px]"
							imageSrc={entry.ogImage ?? undefined}
							logo={entry.brand?.logo}
							name={entry.name}
						/>
					)}
					<div className="min-w-0">
						<h1 className="break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[64px]">
							{entry.name}
						</h1>
						<p className="mt-3 max-w-xl text-[16px] text-foreground/60 leading-relaxed sm:text-[17px]">
							{entry.tagline}
						</p>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<a
						className="inline-flex h-10 items-center gap-1.5 rounded-full bg-foreground px-5 font-medium text-[14px] text-background transition-opacity hover:opacity-85"
						href={withRef(entry.homepageUrl)}
						rel="noopener"
						target="_blank"
					>
						Visit site
						<ArrowUpRight aria-hidden="true" className="size-4" />
					</a>
					{entry.repoUrl && (
						<a
							className="inline-flex h-10 items-center gap-2 rounded-full bg-frame px-4 text-[14px] text-foreground transition-colors hover:bg-frame-hover"
							href={withRef(entry.repoUrl)}
							rel="noopener"
							target="_blank"
						>
							<GithubMark className="size-4" />
							GitHub
						</a>
					)}
					{entry.docsUrl && (
						<a
							className="inline-flex h-10 items-center rounded-full bg-frame px-4 text-[14px] text-foreground transition-colors hover:bg-frame-hover"
							href={withRef(entry.docsUrl)}
							rel="noopener"
							target="_blank"
						>
							Docs
						</a>
					)}
					{actions}
				</div>
			</header>

			<Showcase entry={entry} />

			<div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
				<div className="max-w-[680px] space-y-9">
					{entry.description && (
						<Prose title="About">
							<p className="whitespace-pre-wrap">{entry.description}</p>
						</Prose>
					)}
					{SECTIONS.map(
						([key, title]) =>
							body[key] && (
								<Prose key={key} title={title}>
									<p>{body[key]}</p>
								</Prose>
							)
					)}
					{body.keyFeatures && body.keyFeatures.length > 0 && (
						<Prose title="Key features">
							<ul className="space-y-2">
								{body.keyFeatures.map((feature) => (
									<li className="flex gap-3" key={feature}>
										<span className="mt-[0.7em] size-1.5 shrink-0 rounded-full bg-foreground/30" />
										{feature}
									</li>
								))}
							</ul>
						</Prose>
					)}
					{entry.installSnippet && (
						<Prose title="Install">
							<pre className="overflow-x-auto rounded-xl bg-frame px-4 py-3.5 font-sans text-[14px] text-foreground/85">
								<code>{entry.installSnippet}</code>
							</pre>
						</Prose>
					)}
					{(entry.discountCode || entry.pricingNotes) && (
						<div className="rounded-2xl bg-frame p-5 text-[15px]">
							{entry.pricingNotes && (
								<p className="text-foreground/70">{entry.pricingNotes}</p>
							)}
							{entry.discountCode && (
								<p className="mt-2 text-foreground">
									Code <strong>{entry.discountCode}</strong>
									{entry.discountValue && (
										<span className="ml-2 text-foreground/50">
											{entry.discountValue}
										</span>
									)}
								</p>
							)}
						</div>
					)}
				</div>
				<aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
					<Facts entry={entry} />
					{entry.categories.length > 0 && (
						<div className="flex flex-wrap gap-1.5">
							{entry.categories.map((category) => (
								<Link
									className="inline-flex h-8 items-center rounded-full bg-frame px-3 text-[13px] text-foreground/70 transition-colors hover:bg-frame-hover hover:text-foreground"
									href={`${copy.path}?category=${encodeURIComponent(category)}`}
									key={category}
								>
									{category}
								</Link>
							))}
						</div>
					)}
				</aside>
			</div>
		</div>
	);
}
