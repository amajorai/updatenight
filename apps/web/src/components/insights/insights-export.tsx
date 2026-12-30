"use client";

import type { AccountInsights } from "@updatenight/types/account-insights";
import { Download } from "lucide-react";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { insightsCsv, insightsFileName } from "@/src/lib/insight-text";

/**
 * Saves the days on the page as a CSV file. It is made in the browser from
 * the numbers the page already has, so it holds nothing else.
 */
export function InsightsExport({ insights }: { insights: AccountInsights }) {
	const save = () => {
		const file = new Blob([insightsCsv(insights)], {
			type: "text/csv;charset=utf-8",
		});
		const url = URL.createObjectURL(file);
		const link = document.createElement("a");
		link.href = url;
		link.download = insightsFileName(insights);
		link.click();
		// The browser reads the file after the click, so not at once.
		window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
	};
	return (
		<button
			className={`${SECONDARY_ACTION} pointer-coarse:min-h-11`}
			onClick={save}
			type="button"
		>
			<Download aria-hidden="true" className="size-4" />
			Export CSV
		</button>
	);
}
