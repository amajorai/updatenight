import { GithubMark } from "@updatenight/icons/github";
import {
	EntryLogoTile,
	githubRepoFromImage,
} from "@updatenight/ui/components/entry-card-media";
import { ArrowUpRight, BookOpen } from "lucide-react";
import Link from "next/link";
import {
	type OverflowItem,
	OverflowRow,
} from "@/src/components/entry-page/overflow-row";
import { withRef } from "@/src/lib/news";

export interface Crumb {
	href: string;
	label: string;
}

/** The grey pill every secondary action on an entry page wears. */
export const ENTRY_ACTION =
	"inline-flex h-10 items-center gap-2 rounded-full bg-frame px-4 text-[14px] text-foreground outline-none transition-colors hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring";

/** The Share menu's trigger, made the same pill (it is an outline by default). */
export const ENTRY_SHARE =
	"h-10 gap-2 border-0 bg-frame px-4 font-normal text-[14px] hover:bg-frame-hover";

/** The save button, as a round pill of the same height and fill. */
export const ENTRY_SAVE = "size-10 rounded-full bg-frame hover:bg-frame-hover";

/**
 * The top of a page about one entry (tool, skill, MCP server or component
 * library): where it sits in the catalog, its logo and name in the display
 * serif, one line about it, and the links out as pills.
 */
export function EntryHeader({
	actions = [],
	crumbs,
	docsUrl,
	entryLogo,
	homepageUrl,
	imageSrc,
	linkRel,
	logo,
	name,
	repoUrl,
	tagline,
}: {
	/** After the links out. What does not fit the width folds into "…". */
	actions?: OverflowItem[];
	crumbs: Crumb[];
	docsUrl?: string | null;
	/** The entry's own logo, shown when its maker has none. */
	entryLogo?: string;
	homepageUrl?: string | null;
	imageSrc?: string | null;
	/** rel of the links out (see outboundRel in lib/seo/links). */
	linkRel: string;
	/** The maker's logo. */
	logo?: string;
	name: string;
	repoUrl?: string | null;
	tagline?: string;
}) {
	const hasLogo =
		Boolean(logo) ||
		Boolean(entryLogo) ||
		Boolean(githubRepoFromImage(imageSrc));
	const links: OverflowItem[] = [];
	if (homepageUrl) {
		links.push({
			id: "visit",
			label: "Visit site",
			pin: true,
			node: (
				<a
					className="inline-flex h-10 items-center gap-1.5 rounded-full bg-foreground px-5 font-medium text-[14px] text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
					href={withRef(homepageUrl)}
					rel={linkRel}
					target="_blank"
				>
					Visit site
					<ArrowUpRight aria-hidden="true" className="size-4" />
				</a>
			),
		});
	}
	if (repoUrl) {
		links.push({
			id: "github",
			label: "GitHub",
			node: (
				<a
					className={ENTRY_ACTION}
					href={withRef(repoUrl)}
					rel={linkRel}
					target="_blank"
				>
					<GithubMark className="size-4" />
					GitHub
				</a>
			),
		});
	}
	if (docsUrl) {
		links.push({
			id: "docs",
			label: "Docs",
			node: (
				<a
					className={ENTRY_ACTION}
					href={withRef(docsUrl)}
					rel={linkRel}
					target="_blank"
				>
					<BookOpen aria-hidden="true" className="size-4" />
					Docs
				</a>
			),
		});
	}
	return (
		<>
			<nav aria-label="Breadcrumb" className="text-[13px] text-foreground/60">
				{crumbs.map((crumb, i) => (
					<span key={crumb.href}>
						{i > 0 && (
							<span aria-hidden="true" className="mx-2 text-foreground/25">
								/
							</span>
						)}
						<Link className="hover:text-foreground" href={crumb.href}>
							{crumb.label}
						</Link>
					</span>
				))}
			</nav>

			<header className="mt-6 mb-8 flex flex-col gap-6 sm:mb-10 lg:flex-row lg:items-end lg:justify-between">
				<div className="flex min-w-0 items-start gap-5">
					{hasLogo && (
						<EntryLogoTile
							className="size-16 rounded-[18px] sm:size-[72px]"
							entryLogo={entryLogo}
							imageSrc={imageSrc ?? undefined}
							logo={logo}
							name={name}
						/>
					)}
					<div className="min-w-0">
						<h1 className="break-words font-display font-normal text-[44px] text-foreground leading-[0.95] tracking-[-0.01em] sm:text-[64px]">
							{name}
						</h1>
						{tagline && (
							<p className="mt-3 max-w-xl text-[16px] text-foreground/60 leading-relaxed sm:text-[17px]">
								{tagline}
							</p>
						)}
					</div>
				</div>
				<OverflowRow
					className="lg:min-w-60 lg:flex-1 lg:justify-end"
					items={[...links, ...actions]}
				/>
			</header>
		</>
	);
}
