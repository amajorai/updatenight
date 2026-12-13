import type {
	IssueSponsor,
	IssueTrendingPick,
} from "@updatenight/types/newsletter";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import {
	EYEBROW,
	PANEL,
	SECONDARY_ACTION,
} from "@/src/components/gallery/gallery-classes";
import { outboundRel } from "@/src/lib/seo/links";
import { SITE_URL } from "@/src/lib/site";
import {
	pathOnSite,
	trendingSignalLabel,
	videoCountLabel,
} from "./issue-format";
import { IssueSection } from "./issue-section";

const TRENDING_LINK =
	"font-medium text-[15.5px] text-foreground underline-offset-2 outline-none hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring";

/** A trending name: its page on the site when it has one, else its own site in a new tab. */
function TrendingName({ pick }: { pick: IssueTrendingPick }) {
	const path = pathOnSite(pick.url, SITE_URL);
	if (path) {
		return (
			<Link className={TRENDING_LINK} href={path}>
				{pick.name}
			</Link>
		);
	}
	return (
		<a
			className={cn(TRENDING_LINK, "inline-flex items-center gap-1")}
			href={pick.url}
			rel="noopener noreferrer"
			target="_blank"
		>
			{pick.name}
			<ArrowUpRight aria-hidden="true" className="size-3.5 opacity-50" />
			<span className="sr-only"> (opens in a new tab)</span>
		</a>
	);
}

/** Tools people talked about this period, in one soft frame. */
export function IssueTrending({ trending }: { trending: IssueTrendingPick[] }) {
	if (trending.length === 0) {
		return null;
	}
	return (
		<IssueSection title="People are talking about">
			<ul className={cn(PANEL, "divide-y divide-border py-1 sm:py-1")}>
				{trending.map((pick) => {
					const facts = [
						trendingSignalLabel(pick),
						videoCountLabel(pick.videos),
					].filter((fact): fact is string => Boolean(fact));
					return (
						<li className="py-4" key={pick.url}>
							<TrendingName pick={pick} />
							{pick.description && (
								<p className="mt-1 text-[14px] text-foreground/65 leading-relaxed">
									{pick.description}
								</p>
							)}
							{facts.length > 0 && (
								<p className="mt-1.5 text-[12.5px] text-foreground/45">
									{facts.join(" · ")}
								</p>
							)}
						</li>
					);
				})}
			</ul>
		</IssueSection>
	);
}

/** The paid placement of an issue, always labelled as one. */
export function IssueSponsorBlock({ sponsor }: { sponsor: IssueSponsor }) {
	return (
		<aside aria-label="Sponsor" className={cn(PANEL, "mt-16")}>
			<p className={EYEBROW}>Sponsor</p>
			<p className="mt-3 font-display text-[28px] text-foreground leading-none tracking-[-0.01em]">
				{sponsor.name}
			</p>
			<p className="mt-3 text-[15px] text-foreground/70 leading-relaxed">
				{sponsor.text}
			</p>
			<a
				className={cn(SECONDARY_ACTION, "mt-5 bg-background")}
				href={sponsor.url}
				rel={outboundRel({ sponsored: true })}
				target="_blank"
			>
				Visit {sponsor.name}
				<ArrowUpRight aria-hidden="true" className="size-4" />
				<span className="sr-only"> (opens in a new tab)</span>
			</a>
		</aside>
	);
}
