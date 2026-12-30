"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { useState } from "react";
import { DealCard } from "@/src/components/deals/deal-card";
import {
	type DealFilters,
	type DealsPage,
	type DealView,
	dealPath,
	dealsApiPath,
	dealsHref,
} from "@/src/lib/deals";
import { absoluteUrl } from "@/src/lib/json-ld";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

/** The no-JavaScript link to the next page: the page URL plus the cursor. */
function nextPageHref(filters: DealFilters, cursor: string): string {
	const href = dealsHref(filters);
	const join = href.includes("?") ? "&" : "?";
	return `${href}${join}cursor=${encodeURIComponent(cursor)}`;
}

/**
 * "Load more" under the server-rendered grid: fetches the next page by
 * cursor and appends it. Without JavaScript the button is a plain link to
 * the next page.
 */
export function DealsLoadMore({
	apiFilters,
	filters,
	nextCursor,
	now,
}: {
	/** The filters of the API call, with the campaign and country resolved. */
	apiFilters: DealFilters & { campaign: string; country: string };
	/** The page URL's filters. */
	filters: DealFilters;
	nextCursor?: string;
	now: number;
}) {
	const [deals, setDeals] = useState<DealView[]>([]);
	const [cursor, setCursor] = useState(nextCursor);
	const [loading, setLoading] = useState(false);
	const [failed, setFailed] = useState(false);

	async function loadMore() {
		if (!cursor) {
			return;
		}
		setLoading(true);
		setFailed(false);
		try {
			const res = await fetch(
				`${SERVER_URL}${dealsApiPath({ ...apiFilters, cursor })}`,
				{ credentials: "omit" }
			);
			if (!res.ok) {
				throw new Error(`deals ${res.status}`);
			}
			const page = (await res.json()) as DealsPage;
			setDeals((current) => [...current, ...page.deals]);
			setCursor(page.nextCursor);
		} catch {
			setFailed(true);
		} finally {
			setLoading(false);
		}
	}

	return (
		<>
			{deals.length > 0 && (
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{deals.map((deal) => (
						<DealCard
							deal={deal}
							key={deal._id}
							now={now}
							shareUrl={absoluteUrl(dealPath(apiFilters.campaign, deal._id))}
						/>
					))}
				</div>
			)}
			{cursor && (
				<div className="mt-4 flex flex-col items-center gap-2">
					<a
						aria-disabled={loading}
						className={buttonVariants({ variant: "outline" })}
						href={nextPageHref(filters, cursor)}
						onClick={(event) => {
							event.preventDefault();
							if (!loading) {
								loadMore();
							}
						}}
						rel="next"
					>
						{loading ? "Loading deals" : "Load more deals"}
					</a>
					<p aria-live="polite" className="text-muted-foreground text-xs">
						{failed ? "Could not load more deals. Try again." : ""}
					</p>
				</div>
			)}
		</>
	);
}
