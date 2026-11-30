"use client";

import { Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
	isListingKind,
	type ListingKind,
	listingPath,
} from "@/src/lib/share/embed";
import {
	fetchPublisherShareCounts,
	type PublisherShareCounts,
} from "@/src/lib/share/publisher-counts";
import { ownerShareText } from "@/src/lib/share/text";
import { ListingPromote } from "./listing-promote";
import { PageShare } from "./page-share";

export interface PublisherShareEntry {
	kind: string;
	name: string;
	slug: string;
	tagline?: string;
}

/**
 * For members of a publisher: share the page and each listing with a
 * prefilled post in the publisher's own voice, see how often each was shared,
 * and get a badge or an embed card for the page or any listing.
 */
export function PublisherShare({
	description,
	entries,
	logo,
	name,
	slug,
}: {
	description?: string;
	entries: PublisherShareEntry[];
	logo?: string;
	name: string;
	slug: string;
}) {
	const [counts, setCounts] = useState<PublisherShareCounts | null>(null);
	const [target, setTarget] = useState("publisher");

	useEffect(() => {
		let live = true;
		fetchPublisherShareCounts(slug).then((result) => {
			if (live) {
				setCounts(result);
			}
		});
		return () => {
			live = false;
		};
	}, [slug]);

	const listings = entries.filter(
		(entry): entry is PublisherShareEntry & { kind: ListingKind } =>
			isListingKind(entry.kind)
	);
	const countOf = (entry: PublisherShareEntry) =>
		counts?.entries.find(
			(row) => row.kind === entry.kind && row.slug === entry.slug
		)?.total ?? 0;
	const picked = listings.find(
		(entry) => `${entry.kind}:${entry.slug}` === target
	);

	return (
		<section className="mt-12 border-foreground/10 border-t px-4 pt-8 sm:px-6">
			<div className="mx-auto max-w-3xl">
				<div className="mb-6 flex flex-wrap items-end justify-between gap-3">
					<div>
						<h2 className="mb-1 font-semibold text-foreground text-lg">
							Share and promote
						</h2>
						<p className="text-foreground/50 text-sm">
							{counts
								? `Shared ${counts.total} ${counts.total === 1 ? "time" : "times"} from Update Night. Only your team sees this.`
								: "Post your listings with a ready text, and add a badge to your site."}
						</p>
					</div>
					<PageShare
						count={{ kind: "publisher", slug }}
						kind="publisher"
						path={`/publishers/${slug}`}
						text={ownerShareText({ kind: "publisher", name })}
						title={name}
						trigger={
							<>
								<Share2 aria-hidden="true" className="size-4" />
								Share your page
							</>
						}
					/>
				</div>

				{listings.length > 0 && (
					<ul className="mb-8 divide-y divide-foreground/8 rounded-xl border border-foreground/8">
						{listings.map((entry) => (
							<li
								className="flex items-center gap-3 px-3 py-2.5"
								key={`${entry.kind}:${entry.slug}`}
							>
								<div className="min-w-0 flex-1">
									<p className="truncate font-medium text-foreground text-sm">
										{entry.name}
									</p>
									<p className="text-foreground/45 text-xs tabular-nums">
										{counts
											? `${countOf(entry)} ${countOf(entry) === 1 ? "share" : "shares"}`
											: " "}
									</p>
								</div>
								<PageShare
									count={{ kind: entry.kind, slug: entry.slug }}
									kind={entry.kind}
									path={listingPath(entry.kind, entry.slug)}
									text={ownerShareText({
										kind: entry.kind,
										name: entry.name,
										tagline: entry.tagline,
									})}
									title={entry.name}
									trigger={
										<>
											<Share2 aria-hidden="true" className="size-4" />
											Share your listing
										</>
									}
									triggerClassName="h-8 px-3 text-[13px]"
								/>
							</li>
						))}
					</ul>
				)}

				<label className="mb-3 flex flex-wrap items-center gap-2 text-foreground/70 text-sm">
					Badge and card for
					<select
						className="h-8 rounded-lg border border-foreground/15 bg-background px-2 text-foreground text-sm"
						onChange={(event) => setTarget(event.target.value)}
						value={target}
					>
						<option value="publisher">{name} (publisher page)</option>
						{listings.map((entry) => (
							<option
								key={`${entry.kind}:${entry.slug}`}
								value={`${entry.kind}:${entry.slug}`}
							>
								{entry.name}
							</option>
						))}
					</select>
				</label>
				<ListingPromote
					defaultOpen
					key={target}
					kind={picked?.kind ?? "publisher"}
					logo={picked ? undefined : logo}
					name={picked?.name ?? name}
					slug={picked?.slug ?? slug}
					summary="Badge and embed card"
					tagline={picked ? picked.tagline : description}
				/>
			</div>
		</section>
	);
}
