import { describe, expect, it } from "bun:test";
import { TimeZoneProvider } from "@updatenight/ui/components/time-zone";
import { renderToStaticMarkup } from "react-dom/server";
import { endsLabel } from "./countries";
import { SaleDates } from "./sale-dates";

const SINGAPORE = "Asia/Singapore";
const TAGS = /<[^>]+>/g;
/** Midnight in Singapore after 12 December. */
const END = "2026-12-12T16:00:00.000Z";

function label(now: string, endsAt = END, zone = SINGAPORE) {
	return endsLabel(endsAt, new Date(now), zone);
}

function saleDays(startsAt: string, endsAt: string): string {
	return renderToStaticMarkup(
		<TimeZoneProvider initial={`fixed:${SINGAPORE}`}>
			<SaleDates format="shortDate" sale={{ endsAt, startsAt }} />
		</TimeZoneProvider>
	)
		.split(TAGS)
		.join("");
}

describe("endsLabel", () => {
	it("says today on the last day of a deal that ends at midnight", () => {
		expect(label("2026-12-12T02:00:00.000Z")).toEqual({
			label: "Ends today",
			urgent: true,
		});
		expect(label("2026-12-12T15:59:59.999Z").label).toBe("Ends today");
	});

	it("counts tomorrow and later days from the last day too", () => {
		expect(label("2026-12-11T02:00:00.000Z")).toEqual({
			label: "Ends tomorrow",
			urgent: true,
		});
		expect(label("2026-12-08T02:00:00.000Z")).toEqual({
			label: "Ends 12 Dec",
			urgent: false,
		});
	});

	it("says Ended from the real end on, not before", () => {
		expect(label(END)).toEqual({ label: "Ended", urgent: false });
		expect(label("2026-12-12T16:00:00.001Z").label).toBe("Ended");
	});

	it("keeps the day of an end that is not at midnight", () => {
		const evening = "2026-12-12T12:00:00.000Z";
		expect(label("2026-12-12T02:00:00.000Z", evening).label).toBe("Ends today");
		expect(label("2026-12-11T02:00:00.000Z", evening).label).toBe(
			"Ends tomorrow"
		);
	});
});

describe("SaleDates", () => {
	it("shows a sale of one day as that day", () => {
		expect(saleDays("2026-12-11T16:00:00.000Z", END)).toBe("12 Dec");
	});

	it("ends a longer sale on its last day, not at the midnight after", () => {
		expect(saleDays("2026-12-09T16:00:00.000Z", END)).toBe("10 Dec to 12 Dec");
	});
});
