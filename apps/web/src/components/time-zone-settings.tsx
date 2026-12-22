"use client";

import {
	NativeSelect,
	NativeSelectOption,
} from "@updatenight/ui/components/native-select";
import { useTimeZone } from "@updatenight/ui/components/time-zone";
import {
	browserTimeZone,
	timeZoneNames,
	zoneLongLabel,
} from "@updatenight/ui/lib/time-zone";
import { useEffect, useState } from "react";
import { PANEL, SECTION_TITLE } from "@/src/components/gallery/gallery-classes";

const AUTO = "auto";

/** "America/New_York" as "America/New York". */
function zoneOption(zone: string): string {
	return zone.replaceAll("_", " ");
}

/**
 * The Timezone setting: Auto follows the browser, or a zone picked by hand.
 * It is kept in this browser, like the theme.
 */
export function TimeZoneSettings() {
	const { choose, mode, zone } = useTimeZone();
	// The list and the browser's own zone are only known in the browser.
	const [names, setNames] = useState<string[]>([]);
	const [detected, setDetected] = useState<string | null>(null);
	useEffect(() => {
		setNames(timeZoneNames());
		setDetected(browserTimeZone());
	}, []);

	const picked = mode === "fixed" ? zone : AUTO;
	// A zone under an older name may be missing from the browser's list.
	const extra = picked !== AUTO && !names.includes(picked);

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
			<NativeSelect
				aria-describedby="account-timezone-hint"
				aria-labelledby="account-timezone-title"
				className="w-full sm:max-w-sm"
				onChange={(event) =>
					choose(event.target.value === AUTO ? null : event.target.value)
				}
				value={picked}
			>
				<NativeSelectOption value={AUTO}>
					{detected ? `Auto: ${zoneLongLabel(null, detected)}` : "Auto"}
				</NativeSelectOption>
				{extra && (
					<NativeSelectOption value={picked}>
						{zoneOption(picked)}
					</NativeSelectOption>
				)}
				{names.map((name) => (
					<NativeSelectOption key={name} value={name}>
						{zoneOption(name)}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</section>
	);
}
