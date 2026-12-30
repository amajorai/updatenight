import {
	githubRepoFromImage,
	isGithubCardCopy,
	RepoTile,
} from "@updatenight/ui/components/entry-card-media";
import Link from "next/link";
import type { ReactNode } from "react";
import { EntryHeader } from "@/src/components/entry-page/entry-header";
import type { OverflowItem } from "@/src/components/entry-page/overflow-row";
import {
	PANEL,
	SECTION_TITLE,
	TAG,
} from "@/src/components/gallery/gallery-classes";
import { ImageCarousel } from "@/src/components/image-carousel";
import { PAGE_FRAME, PAGE_TOP } from "@/src/components/page-shell";
import { EntrySecurity } from "@/src/components/security/entry-security";
import { agentInstallOptions } from "@/src/lib/agents/registry";
import { directoryHref } from "@/src/lib/directory";
import type { EntryDetail } from "@/src/lib/fetch-entry-detail";
import { outboundRel } from "@/src/lib/seo/links";
import { InstallOptions, installNote } from "./install-options";

const SECTIONS = [
	["overview", "Overview"],
	["useCases", "Use cases"],
	["limitations", "Limitations"],
] as const;

const PRICING_LABEL: Record<string, string> = {
	free: "Free",
	freemium: "Free plan",
	paid: "Paid",
	"open-source": "Open source",
};

function Prose({ children, title }: { children: ReactNode; title: string }) {
	return (
		<section>
			<h2 className={`mb-2.5 ${SECTION_TITLE}`}>{title}</h2>
			<div className="whitespace-pre-wrap break-words text-[15.5px] text-foreground/70 leading-[1.7]">
				{children}
			</div>
		</section>
	);
}

/** Its own screenshots, else the tile of its GitHub repository. */
function Pictures({ entry }: { entry: EntryDetail }) {
	const all = [entry.ogImage, ...(entry.screenshots ?? [])].filter(
		(src): src is string => Boolean(src)
	);
	const own = all.filter(
		(src) => !(githubRepoFromImage(src) || isGithubCardCopy(src))
	);
	const repo = entry.github?.repo;
	const tile = repo ? (
		<div className="h-40 overflow-hidden rounded-3xl sm:h-56">
			<RepoTile name={entry.name} repo={repo} stars={entry.github?.stars} />
		</div>
	) : null;
	return own.length > 0 ? (
		<ImageCarousel
			fallback={tile}
			frameClassName="overflow-hidden rounded-2xl ring-1 ring-black/[0.05] dark:ring-white/[0.07]"
			images={own}
			name={entry.name}
			playerSurface="var(--frame)"
		/>
	) : (
		tile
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
				key="publisher"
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
	if (entry.github?.stars !== undefined) {
		rows.push(["GitHub stars", entry.github.stars.toLocaleString("en-US")]);
	}
	return (
		rows.length > 0 && (
			<dl className="divide-y divide-border rounded-2xl border border-border text-[14px]">
				{rows.map(([label, value]) => (
					<div className="flex justify-between gap-4 px-4 py-3" key={label}>
						<dt className="shrink-0 text-foreground/60">{label}</dt>
						<dd className="min-w-0 truncate text-right text-foreground">
							{value}
						</dd>
					</div>
				))}
			</dl>
		)
	);
}

/**
 * The page of one agent: how to install it comes right under its name, then
 * its pictures and the write-up of its tool entry beside a short fact sheet.
 * The install text stored on the entry is never shown here.
 */
export function AgentPage({
	actions,
	children,
	entry,
}: {
	actions?: OverflowItem[];
	/** Shown under the write-up, for example the replies. */
	children?: ReactNode;
	entry: EntryDetail;
}) {
	const body = entry.body ?? {};
	const options = agentInstallOptions(entry.slug);
	return (
		<div className={`${PAGE_FRAME} ${PAGE_TOP} pb-20`}>
			<EntryHeader
				actions={actions}
				crumbs={[{ href: directoryHref({ type: "agents" }), label: "Agents" }]}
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

			<section aria-label="Install" className={`mb-10 ${PANEL}`}>
				<h2 className={SECTION_TITLE}>Install {entry.name}</h2>
				<p className="mt-1.5 mb-5 max-w-xl text-[14px] text-foreground/60 leading-relaxed">
					{installNote(options)}
				</p>
				<InstallOptions
					blockClassName="bg-background"
					name={entry.name}
					options={options}
				/>
			</section>

			<Pictures entry={entry} />

			<div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-16">
				<div className="min-w-0 max-w-[680px] space-y-9">
					<EntrySecurity kind="tool" slug={entry.slug} />
					{entry.description && (
						<Prose title="About">{entry.description}</Prose>
					)}
					{SECTIONS.map(
						([key, title]) =>
							body[key] && (
								<Prose key={key} title={title}>
									{body[key]}
								</Prose>
							)
					)}
					{body.keyFeatures && body.keyFeatures.length > 0 && (
						<Prose title="Key features">
							<ul className="list-disc space-y-2 pl-5">
								{body.keyFeatures.map((feature) => (
									<li key={feature}>{feature}</li>
								))}
							</ul>
						</Prose>
					)}
				</div>
				<aside className="min-w-0 space-y-5 lg:sticky lg:top-6 lg:self-start">
					<Facts entry={entry} />
					{entry.categories.length > 0 && (
						<div className="flex flex-wrap gap-1.5">
							{entry.categories.map((category) => (
								<Link
									className={`${TAG} transition-colors hover:bg-frame-hover hover:text-foreground`}
									href={directoryHref({ type: "agents", category })}
									key={category}
								>
									{category}
								</Link>
							))}
						</div>
					)}
				</aside>
			</div>
			{children}
		</div>
	);
}
