"use client";

import { SelectField } from "@updatenight/ui/components/select-field";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import {
	browserTimeZone,
	timeZoneNames,
	zoneLongLabel,
	zoneOffsetLabel,
} from "@updatenight/ui/lib/time-zone";
import { useEffect, useState } from "react";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";

const AUTO = "auto";

/** "America/New_York" as "America/New York", also found by "GMT-5". */
function zoneOption(zone: string) {
	return {
		keywords: zoneOffsetLabel(null, zone),
		label: zone.replaceAll("_", " "),
		value: zone,
	};
}

/**
 * The Timezone setting: Auto follows the browser, or a zone picked by hand.
 * It is kept in this browser, like the theme.
 */
export function TimeZoneSettings() {
	const { choose, mode, zone } = useTimeZone();
	// The list and the browser's own zone are only known in the browser.
	const [zones, setZones] = useState<ReturnType<typeof zoneOption>[]>([]);
	const [detected, setDetected] = useState<string | null>(null);
	useEffect(() => {
		setZones(timeZoneNames().map(zoneOption));
		setDetected(browserTimeZone());
	}, []);

	const picked = mode === "fixed" ? zone : AUTO;
	// A zone under an older name may be missing from the browser's list.
	const extra = picked !== AUTO && !zones.some(({ value }) => value === picked);

	return (
		<section aria-labelledby="account-timezone-title" className={PANEL}>
			<h2 className={`${SECTION_TITLE} mb-1`} id="account-timezone-title">
				Timezone
			</h2>
			<p
				className="mb-4 text-[14px] text-muted-foreground"
				id="account-timezone-hint"
			>
				Dates and times on the site show in this zone. Auto follows your device,
				also when you travel. Saved in this browser.
			</p>
			<SelectField
				aria-describedby="account-timezone-hint"
				aria-labelledby="account-timezone-title"
				className="w-full sm:max-w-sm"
				onValueChange={(next) => choose(next === AUTO ? null : next)}
				options={[
					{
						label: detected ? `Auto: ${zoneLongLabel(null, detected)}` : "Auto",
						value: AUTO,
					},
					...(extra ? [zoneOption(picked)] : []),
					...zones,
				]}
				value={picked}
			/>
		</section>
	);
}
