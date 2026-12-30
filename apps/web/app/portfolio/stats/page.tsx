import { redirect } from "next/navigation";
import { insightsFromStats } from "@/src/lib/insight-paths";

/** The old address of your numbers: they are on the Insights page now. */
export default async function PortfolioStatsPage({
	searchParams,
}: {
	searchParams: Promise<{ days?: string | string[] }>;
}) {
	redirect(insightsFromStats((await searchParams).days));
}
