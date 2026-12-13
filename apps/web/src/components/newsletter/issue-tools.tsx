import type { IssueToolPick } from "@updatenight/types/newsletter";
import {
	CARD_PICTURE,
	EntryCardPlaceholder,
} from "@updatenight/ui/components/entry-card";
import {
	EntryLogoTile,
	formatStars,
	githubRepoFromImage,
	isGithubCardCopy,
	RepoTile,
	StarIcon,
} from "@updatenight/ui/components/entry-card-media";
import Link from "next/link";
import { pricingLabel, sitePath, toolKindLabel } from "./issue-format";
import { IssueSection } from "./issue-section";
import { PickImage } from "./pick-image";

const PICK_SIZES = "(min-width: 768px) 360px, 90vw";

/** The picture of a pick as the directory cards show it. */
function ToolMedia({ tool }: { tool: IssueToolPick }) {
	const placeholder = <EntryCardPlaceholder name={tool.name} />;
	// Our stored copy of a GitHub preview card is a wall of small numbers,
	// and a pick does not carry its repository for the repo tile, so the
	// name tile stands in, as on a card without a picture.
	if (!tool.image || isGithubCardCopy(tool.image)) {
		return placeholder;
	}
	const repo = githubRepoFromImage(tool.image);
	if (repo) {
		return <RepoTile name={tool.name} repo={repo} stars={tool.stars} />;
	}
	return (
		<PickImage
			className="object-top"
			fallback={placeholder}
			sizes={PICK_SIZES}
			src={tool.image}
		/>
	);
}

function ToolCard({ tool }: { tool: IssueToolPick }) {
	const href = sitePath(tool.url);
	const facts = [toolKindLabel(tool.kind), pricingLabel(tool.pricing)].filter(
		(fact): fact is string => Boolean(fact)
	);
	return (
		<li className="group/card relative flex flex-col">
			<div className={CARD_PICTURE}>
				<div className="relative size-full transition-transform duration-500 ease-out group-hover/card:scale-[1.03]">
					<ToolMedia tool={tool} />
				</div>
			</div>
			<div className="flex items-center gap-3 px-0.5 pt-3">
				<EntryLogoTile imageSrc={tool.image} name={tool.name} />
				<div className="min-w-0 flex-1">
					<h3 className="truncate font-medium text-[15px] text-foreground leading-5 tracking-[-0.01em]">
						{href ? (
							<Link
								className="rounded-sm underline-offset-2 outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-ring group-hover/card:underline"
								href={href}
							>
								{tool.name}
							</Link>
						) : (
							tool.name
						)}
					</h3>
					<p className="truncate text-[13px] text-muted-foreground leading-5">
						{tool.tagline}
					</p>
				</div>
			</div>
			{tool.blurb && (
				<p className="mt-3 px-0.5 text-[14.5px] text-foreground/70 leading-relaxed">
					{tool.blurb}
				</p>
			)}
			<p className="mt-2.5 flex flex-wrap items-center gap-x-1.5 px-0.5 text-[12.5px] text-foreground/50">
				{facts.join(" · ")}
				{tool.stars !== undefined && tool.stars > 0 && (
					<>
						<span aria-hidden="true">·</span>
						<span className="inline-flex items-center gap-1 tabular-nums">
							<StarIcon className="size-3" />
							{formatStars(tool.stars)}
							<span className="sr-only"> stars on GitHub</span>
						</span>
					</>
				)}
			</p>
		</li>
	);
}

/** The tools of an issue, each led by its picture, linked to its page on the site. */
export function IssueTools({ tools }: { tools: IssueToolPick[] }) {
	if (tools.length === 0) {
		return null;
	}
	return (
		<IssueSection title="Tools worth a look">
			{/* grid-cols-1 keeps the one phone column at the screen width: an auto
			column grows to the one-line tagline of the widest card. */}
			<ul className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2">
				{tools.map((tool) => (
					<ToolCard key={tool.entryId} tool={tool} />
				))}
			</ul>
		</IssueSection>
	);
}
