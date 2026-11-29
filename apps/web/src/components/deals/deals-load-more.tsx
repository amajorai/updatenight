"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { useState } from "react";
import { DealCard } from "@/src/components/deals/deal-card";
import {
	DEALS_PATH,
	type DealFilters,
	type DealsPage,
	type DealView,
	dealFiltersQuery,
	dealShareUrl,
	dealsApiPath,
} from "@/src/lib/deals";

const SERVER_URL = process.env.NEXT_PUBLIC_SERVER_URL ?? "";

/**
 * "Load more" under the server-rendered grid: fetches the next page by
 * cursor and appends it. Without JavaScript the button is a plain link to
 * the next page.
 */
export function DealsLoadMore({
	filters,
	nextCursor,
	pageUrl,
}: {
	filters: DealFilters;
	nextCursor?: string;
	pageUrl: string;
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
				`${SERVER_URL}${dealsApiPath({ ...filters, cursor })}`,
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

	const nextHref = cursor
		? `${DEALS_PATH}?${dealFiltersQuery({ ...filters, cursor }, { withCursor: true })}`
		: undefined;

	return (
		<>
			{deals.length > 0 && (
				<div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{deals.map((deal) => (
						<DealCard
							deal={deal}
							key={deal._id}
							shareUrl={dealShareUrl(pageUrl, deal)}
						/>
					))}
				</div>
			)}
			{nextHref && (
				<div className="mt-8 flex flex-col items-center gap-2">
					<a
						aria-disabled={loading}
						className={buttonVariants({ variant: "outline" })}
						href={nextHref}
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
