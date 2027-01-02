import { normalizeTags } from "@updatenight/types/tags";
import {
	githubRepoFromImage,
	isGithubCardCopy,
	RepoTile,
	StarIcon,
} from "@updatenight/ui/components/entry-card-media";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import Link from "next/link";
import type { ReactNode } from "react";
import { EntryAccountLine } from "@/src/components/entry-page/entry-account-line";
import { EntryHeader } from "@/src/components/entry-page/entry-header";
import { type Fact, FactList } from "@/src/components/entry-page/fact-list";
import type { OverflowItem } from "@/src/components/entry-page/overflow-row";
import { TAG_LINK } from "@/src/components/gallery/gallery-classes";
import { ImageCarousel } from "@/src/components/image-carousel";
import { MediaGallery } from "@/src/components/media-gallery/media-gallery";
import { OriginMark } from "@/src/components/origin-mark";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { EntrySecurity } from "@/src/components/security/entry-security";
import { SidePanelButton } from "@/src/components/shell/side-panel-button";
import { TagLinks } from "@/src/components/tags/tag-links";
import { entryMedia } from "@/src/lib/entry-media";
import type { EntryDetail } from "@/src/lib/fetch-entry-detail";
import { categoryChipHref } from "@/src/lib/seo/landings";
import { outboundRel } from "@/src/lib/seo/links";

const KIND_COPY = {
	tool: { label: "Tools", path: "/directory?type=tools" },
	skill: { label: "Agent skills", path: "/directory?type=skills" },
	mcp: { label: "MCP servers", path: "/directory?type=mcp" },
} as const;

const PRICING_LABEL: Record<string, string> = {
	free: "Free",
	freemium: "Free plan",
	paid: "Paid",
	"open-source": "Open source",
};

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
			<div className="break-words text-[15.5px] text-foreground/70 leading-[1.7]">
				{children}
			</div>
		</section>
	);
}

function Facts({ entry }: { entry: EntryDetail }) {
	const rows: Fact[] = [];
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
	if (entry.origin === "curated") {
		rows.push([
			"Found by",
			<OriginMark
				className="justify-end"
				key="o"
				origin={entry.origin}
				variant="full"
			/>,
		]);
	}
	if (entry.publishedAt) {
		rows.push([
			"Added",
			<LocalTime
				format="shortMonthYear"
				key="added"
				value={entry.publishedAt}
			/>,
		]);
	}
	if (entry.updatedAt) {
		rows.push([
			"Updated",
			<LocalTime
				format="shortMonthYear"
				key="updated"
				value={entry.updatedAt}
			/>,
		]);
	}
	if (entry.viewCount) {
		rows.push(["Views", formatCount(entry.viewCount)]);
	}
	const github = entry.github;
	if (github?.stars !== undefined) {
		const { owner, repo } = github.repo;
		rows.push([
			"GitHub stars",
			<a
				className="inline-flex items-center gap-1.5 tabular-nums hover:underline"
				href={`https://github.com/${owner}/${repo}/stargazers`}
				key="s"
				rel={outboundRel(entry)}
				target="_blank"
			>
				<StarIcon className="size-3.5" />
				{github.stars.toLocaleString("en-US")}
			</a>,
		]);
	}
	return <FactList facts={rows} />;
}

/** The frame of the pictures: edge to edge on phones, rounded on desktop. */
const SHOWCASE_FRAME =
	"overflow-hidden sm:rounded-2xl shadow-[0_1px_2px_rgb(0_0_0/0.05),0_20px_40px_-20px_rgb(0_0_0/0.28)] ring-1 ring-black/[0.05] dark:ring-white/[0.07]";

/**
 * Picture area: every picture and video of the entry's source, else its
 * stored screenshots, or the repo tile for GitHub-only.
 */
function Showcase({ entry }: { entry: EntryDetail }) {
	const all = [
		...(entry.ogImage ? [entry.ogImage] : []),
		...(entry.screenshots ?? []),
	];
	// GitHub's preview card, or our stored copy of it, is not a real picture.
	const isCard = (src: string) =>
		Boolean(githubRepoFromImage(src)) || isGithubCardCopy(src);
	const real = all.filter((src) => !isCard(src));
	const repo =
		all.map((src) => githubRepoFromImage(src)).find(Boolean) ??
		(all.some(isGithubCardCopy) ? entry.github?.repo : undefined);
	// No picture of its own: a low banner in the colours of the avatar, since
	// the logo and name are already above.
	const banner = repo ? (
		<div className="h-40 overflow-hidden rounded-3xl sm:h-56">
			<RepoTile name={entry.name} repo={repo} stars={entry.github?.stars} />
		</div>
	) : null;
	if (entry.media?.length) {
		return (
			<div className="-mx-4 sm:mx-0">
				<MediaGallery
					fallback={banner}
					frameClassName={SHOWCASE_FRAME}
					media={entryMedia(entry)}
					name={entry.name}
					playerSurface="var(--frame)"
				/>
			</div>
		);
	}
	if (real.length === 0) {
		return banner;
	}
	return (
		<div className="-mx-4 sm:mx-0">
			{/* Screenshots run edge to edge on phones and frameless on desktop,
			    matching the directory gallery cards. */}
			<ImageCarousel
				fallback={banner}
				frameClassName={SHOWCASE_FRAME}
				images={real}
				name={entry.name}
				playerSurface="var(--frame)"
			/>
		</div>
	);
}

/**
 * The page for one tool, skill or MCP server: name and actions on top, the
 * pictures in a big frame, then the write-up beside a short fact sheet.
 */
export function EntryPage({
	actions,
	children,
	entry,
	kind,
}: {
	actions?: OverflowItem[];
	/** Shown under the write-up, for example related links and share tools. */
	children?: ReactNode;
	entry: EntryDetail;
	kind: keyof typeof KIND_COPY;
}) {
	const copy = KIND_COPY[kind];
	const body = entry.body ?? {};
	const category = entry.categories[0];
	const crumbs = [
		{ href: copy.path, label: copy.label },
		...(category
			? [
					{
						href: categoryChipHref(kind, category),
						label: category,
					},
				]
			: []),
	];
	// Beside the page, and in the drawer on phones.
	const panel = (
		<>
			<Facts entry={entry} />
			{entry.categories.length > 0 && (
				<div className="flex flex-wrap gap-1.5">
					{entry.categories.map((category) => (
						<Link
							className={TAG_LINK}
							data-slot="badge"
							href={categoryChipHref(kind, category)}
							key={category}
						>
							{category}
						</Link>
					))}
				</div>
			)}
			<TagLinks tags={normalizeTags(entry.tags ?? [])} />
		</>
	);
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			<SidePanelButton>
				<div className="space-y-5">{panel}</div>
			</SidePanelButton>
			<EntryHeader
				actions={actions}
				crumbs={crumbs}
				docsUrl={entry.docsUrl}
				entryLogo={entry.logo}
				homepageUrl={entry.homepageUrl}
				imageSrc={entry.ogImage}
				linkRel={outboundRel(entry)}
				logo={entry.brand?.logo}
				name={entry.name}
				repoUrl={entry.repoUrl}
				tagline={entry.tagline}
			/>
			<EntryAccountLine entry={entry} />

			<Showcase entry={entry} />

			<div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
				<div className="min-w-0 max-w-[680px] space-y-9">
					<EntrySecurity kind={kind} slug={entry.slug} />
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
							{/* The card stays still; the line scrolls (and fades) inside it. */}
							<div className="rounded-xl bg-frame">
								<pre
									className="overflow-x-auto rounded-xl px-4 py-3.5 font-sans text-[14px] text-foreground/85 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
									// biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard reader scrolls the long line; Safari gives a scrolling box no focus by itself
									tabIndex={0}
								>
									<code className="font-sans">{entry.installSnippet}</code>
								</pre>
							</div>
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
										<span className="ml-2 text-foreground/60">
											{entry.discountValue}
										</span>
									)}
								</p>
							)}
						</div>
					)}
				</div>
				<aside
					aria-label="Facts"
					className="min-w-0 space-y-5 lg:sticky lg:top-6 lg:self-start"
				>
					{panel}
				</aside>
			</div>
			{children}
		</div>
	);
}
