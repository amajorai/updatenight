import { comparisonPath } from "@updatenight/types/landing-compare";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { ComparisonView } from "@/src/components/seo/comparison-pages";
import {
	comparisonMetadata,
	isComparisonIndexable,
} from "@/src/lib/seo/landings-compare";
import {
	fetchComparison,
	fetchLandingOverview,
} from "@/src/lib/seo/landings-data";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

interface Props {
	params: Promise<{ pair: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const [data, overview] = await Promise.all([
		fetchComparison((await params).pair),
		fetchLandingOverview(),
	]);
	return data
		? comparisonMetadata(data, isComparisonIndexable(overview, data.pair))
		: NOT_FOUND_METADATA;
}

export default async function ComparisonPage({ params }: Props) {
	const { pair } = await params;
	const data = await fetchComparison(pair);
	if (!data) {
		notFound();
	}
	// One address per pair: the other order and other spellings move to it.
	if (pair !== data.pair) {
		permanentRedirect(comparisonPath(data.pair));
	}
	return <ComparisonView data={data} />;
}
