import { entryPagePath } from "@updatenight/types/entry-path";
import {
	ADVISORY_ECOSYSTEM_LABELS,
	ADVISORY_SEVERITY_LABELS,
	type AdvisoryEntry,
	type AdvisoryPackage,
	type AdvisorySeverity,
	type PublicSecurityAdvisory,
} from "@updatenight/types/security-advisories";
import { LocalTime } from "@updatenight/ui/components/time-zone";
import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { PANEL, TAG } from "@/src/components/gallery/gallery-classes";
import { packageVersions } from "@/src/lib/security";
import { outboundRel } from "@/src/lib/seo/links";

const SHOWN_PACKAGES = 3;
const SERIOUS: readonly AdvisorySeverity[] = ["critical", "high"];
const CARD_TAG = cn(TAG, "bg-background");

function Packages({ packages }: { packages: readonly AdvisoryPackage[] }) {
	const more = packages.length - SHOWN_PACKAGES;
	return (
		<ul className="space-y-1 text-[13.5px] text-foreground/60 leading-5">
			{packages.slice(0, SHOWN_PACKAGES).map((item) => (
				<li
					className="break-words"
					key={`${item.ecosystem}:${item.name}:${item.affected}`}
				>
					<span className="text-foreground/85">{item.name}</span>{" "}
					{`(${ADVISORY_ECOSYSTEM_LABELS[item.ecosystem]}) ${packageVersions(item)}`}
				</li>
			))}
			{more > 0 && (
				<li className="text-foreground/45">{`and ${more} more in the advisory`}</li>
			)}
		</ul>
	);
}

/** The directory entries that are the affected software itself. */
function AffectedEntries({ entries }: { entries: readonly AdvisoryEntry[] }) {
	const links = entries.flatMap((entry) => {
		const href = entryPagePath(entry);
		return href ? [{ href, name: entry.name }] : [];
	});
	if (links.length === 0) {
		return null;
	}
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<span className="text-[13px] text-foreground/50">In our directory:</span>
			{links.map(({ href, name }) => (
				<Link
					className={`${CARD_TAG} outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring`}
					href={href}
					key={href}
				>
					{name}
				</Link>
			))}
		</div>
	);
}

/** One advisory: how bad, what, which versions, and where to read more. */
export function SecurityCard({
	advisory,
}: {
	advisory: PublicSecurityAdvisory;
}) {
	const { cveId, id, score, severity } = advisory;
	const rating = ADVISORY_SEVERITY_LABELS[severity];
	return (
		<article className={`${PANEL} space-y-3`} data-testid="security-card">
			<div className="flex flex-wrap items-center gap-1.5">
				<span
					className={cn(
						CARD_TAG,
						SERIOUS.includes(severity) && "text-destructive"
					)}
				>
					{score === null ? rating : `${rating} ${score.toFixed(1)}`}
				</span>
				{advisory.exploited && (
					<span className={cn(CARD_TAG, "text-destructive")}>
						<TriangleAlert aria-hidden="true" className="size-3.5" />
						Used in real attacks
					</span>
				)}
				<span className="px-1 text-[12.5px] text-foreground/45 tabular-nums">
					{cveId ?? id}
				</span>
				<span className="ml-auto text-[12.5px] text-foreground/45">
					<LocalTime format="date" value={advisory.publishedAt} />
				</span>
			</div>
			<div>
				<h3 className="break-words font-medium text-[16px] text-foreground leading-6">
					<a
						className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
						href={advisory.url}
						rel={outboundRel()}
						target="_blank"
					>
						{advisory.title}
						<ArrowUpRight
							aria-hidden="true"
							className="ml-1 inline size-4 text-foreground/40"
						/>
						<span className="sr-only"> (GitHub, opens in a new tab)</span>
					</a>
				</h3>
				{advisory.summary && (
					<p className="mt-1.5 line-clamp-3 break-words text-[13.5px] text-foreground/60 leading-5">
						{advisory.summary}
					</p>
				)}
			</div>
			{advisory.packages.length > 0 && (
				<Packages packages={advisory.packages} />
			)}
			<AffectedEntries entries={advisory.entries} />
		</article>
	);
}
