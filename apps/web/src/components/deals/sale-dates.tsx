import { LocalTime } from "@updatenight/ui/components/time-zone";
import {
	type CalendarSeason,
	isOneDaySale,
	lastMoment,
} from "@/src/lib/deal-proposal";

/**
 * "12 Dec", or "27 Nov to 1 Dec": the days of a sale in the viewer's zone.
 * An end at midnight shows the day before.
 */
export function SaleDates({
	format,
	sale,
}: {
	format: "date" | "shortDate";
	sale: Pick<CalendarSeason, "endsAt" | "startsAt">;
}) {
	if (isOneDaySale(sale)) {
		return <LocalTime format={format} value={sale.startsAt} />;
	}
	return (
		<>
			<LocalTime format={format} value={sale.startsAt} /> to{" "}
			<LocalTime format={format} value={lastMoment(sale.endsAt)} />
		</>
	);
}
