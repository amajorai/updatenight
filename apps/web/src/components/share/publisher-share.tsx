"use client";

import { SelectField } from "@updatenight/ui/components/select-field";
import { Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
	EYEBROW,
	MEMBER_PANEL,
	MEMBER_PANEL_TITLE,
} from "@/src/components/gallery/gallery-classes";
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
		fetchPublisherShareCounts(slug)
			.then((result) => {
				if (live) {
					setCounts(result);
				}
			})
			.catch(() => {
				// The panel works without the counts.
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
		<section className={`${MEMBER_PANEL} mb-16`}>
			<div className="mb-6 flex flex-wrap items-end justify-between gap-3">
				<div>
					<p className={EYEBROW}>Your publisher</p>
					<h2 className={`${MEMBER_PANEL_TITLE} mt-2`}>Share and promote</h2>
					<p className="mt-3 max-w-xl text-[15px] text-foreground/60 leading-relaxed">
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
				<ul className="mb-8 divide-y divide-border overflow-hidden rounded-2xl bg-background">
					{listings.map((entry) => (
						<li
							className="flex items-center gap-3 px-4 py-3"
							key={`${entry.kind}:${entry.slug}`}
						>
							<div className="min-w-0 flex-1">
								<p className="truncate font-medium text-[14px] text-foreground">
									{entry.name}
								</p>
								<p className="text-[12.5px] text-foreground/60 tabular-nums">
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

			<div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
				<label className="text-foreground/70" htmlFor="publisher-share-target">
					Badge and card for
				</label>
				<SelectField
					className="max-w-full"
					id="publisher-share-target"
					onValueChange={setTarget}
					options={[
						{ label: `${name} (publisher page)`, value: "publisher" },
						...listings.map((entry) => ({
							label: entry.name,
							value: `${entry.kind}:${entry.slug}`,
						})),
					]}
					size="sm"
					triggerClassName="bg-background"
					value={target}
				/>
			</div>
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
		</section>
	);
}
