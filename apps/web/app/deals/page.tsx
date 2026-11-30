import type { Metadata } from "next";
import {
	DealsRoute,
	dealsRouteMetadata,
	type RawSearchParams,
} from "@/src/components/deals/deals-route";

type SearchParams = Promise<RawSearchParams>;

export async function generateMetadata({
	searchParams,
}: {
	searchParams: SearchParams;
}): Promise<Metadata> {
	return dealsRouteMetadata({ searchParams: await searchParams });
}

/** /deals: the open campaign (else the next one), filtered by the URL. */
export default async function DealsPage({
	searchParams,
}: {
	searchParams: SearchParams;
}) {
	return <DealsRoute searchParams={await searchParams} />;
}
