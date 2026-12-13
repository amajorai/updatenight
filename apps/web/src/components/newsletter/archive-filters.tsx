import { DAILY_DIGEST_SOLD } from "@updatenight/config/newsletter";
import {
	NEWSLETTER_KINDS,
	type NewsletterKind,
} from "@updatenight/types/newsletter";
import Link from "next/link";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { archiveHref, KIND_FILTER_LABELS } from "./issue-format";

/**
 * All, Weekly and Daily as pills over the archive. While no plan sells the
 * daily (DAILY_DIGEST_SOLD) every issue is weekly, so there is nothing to
 * pick and no pills show.
 */
export function ArchiveFilters({
	active,
}: {
	active: NewsletterKind | undefined;
}) {
	if (!DAILY_DIGEST_SOLD) {
		return null;
	}
	const pills = [
		{ href: archiveHref(), label: "All", on: !active },
		...NEWSLETTER_KINDS.map((kind) => ({
			href: archiveHref(kind),
			label: KIND_FILTER_LABELS[kind],
			on: active === kind,
		})),
	];
	return (
		<nav aria-label="Kinds of issues" className="flex flex-wrap gap-1.5">
			{pills.map((pill) => (
				<Link
					aria-current={pill.on ? "page" : undefined}
					className={pillClass(pill.on)}
					href={pill.href}
					key={pill.label}
					scroll={false}
				>
					{pill.label}
				</Link>
			))}
		</nav>
	);
}
