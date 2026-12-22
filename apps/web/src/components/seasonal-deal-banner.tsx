import { LocalTime } from "@updatenight/ui/components/time-zone";
import { connection } from "next/server";
import {
	fetchSeasonalOffer,
	type SeasonalDealAudience,
	seasonalDealCopy,
} from "@/src/lib/seasonal-deal";

/**
 * Black Friday and Cyber Monday banner. Renders nothing outside the two
 * windows, so pages can mount it all year.
 */
export async function SeasonalDealBanner({
	audience,
}: {
	audience: SeasonalDealAudience;
}) {
	// Render on each request, never from a prerendered page, so the server's
	// clock decides and the banner and its code go away at the deal's end.
	await connection();
	const copy = seasonalDealCopy(
		await fetchSeasonalOffer(),
		audience,
		new Date()
	);
	if (!copy) {
		return null;
	}
	return (
		<aside
			aria-label={copy.title}
			className="mx-auto mb-8 max-w-2xl rounded-2xl border bg-card px-4 py-3 text-center text-sm"
		>
			<p className="font-medium text-foreground">{copy.title}</p>
			<p className="text-balance text-muted-foreground">
				{copy.offer} Code{" "}
				<span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-foreground text-xs">
					{copy.code}
				</span>{" "}
				is applied at checkout. Ends{" "}
				<LocalTime format="event" value={copy.endsAt} zoneName="long" />.
			</p>
		</aside>
	);
}
