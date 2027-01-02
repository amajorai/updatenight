import type { Metadata } from "next";
import { ComparisonsView } from "@/src/components/seo/comparison-pages";
import { comparisonsMetadata } from "@/src/lib/seo/landings-compare";
import { fetchLandingOverview } from "@/src/lib/seo/landings-data";

// The list comes from the running API: a build without one would keep an
// empty page.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	return comparisonsMetadata(await fetchLandingOverview());
}

export default async function ComparisonsPage() {
	return <ComparisonsView overview={await fetchLandingOverview()} />;
}
