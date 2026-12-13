"use client";

import type { SubscriberImportResult } from "@updatenight/types/newsletter";
import { AdminNotice } from "@updatenight/ui/components/admin/admin-page";
import { useState } from "react";
import type { ImportWriteResult } from "./newsletter-api";
import { importCounts, importSummary } from "./newsletter-format";
import { useNewsletterWrite } from "./newsletter-parts";

/**
 * The two steps of every import: a dry run that counts and writes nothing,
 * then the run itself, for exactly what the dry run read. `key` names that
 * input (the text, the source, the mail choice); when it changes, the dry
 * run is dropped and has to be done again.
 */
export function useImportSteps(key: string) {
	const { busy, run } = useNewsletterWrite();
	const [checked, setChecked] = useState<{
		key: string;
		result: SubscriberImportResult;
	} | null>(null);
	const [done, setDone] = useState<SubscriberImportResult | null>(null);

	async function step(
		name: string,
		dryRun: boolean,
		request: () => Promise<ImportWriteResult>
	) {
		setDone(null);
		await run(
			name,
			async () => {
				const answer = await request();
				if (answer.ok && answer.result) {
					if (dryRun) {
						setChecked({ key, result: answer.result });
					} else {
						setChecked(null);
						setDone(answer.result);
					}
				}
				return answer;
			},
			dryRun
				? { failure: "The file could not be checked" }
				: { failure: "The import did not work", success: "Import done" }
		);
	}

	const dryResult = checked?.key === key ? checked.result : null;
	return { busy, done, dryResult, step };
}

/** The counts of a dry run or a run, as four numbers and one sentence. */
export function ImportResultView({
	result,
}: {
	result: SubscriberImportResult;
}) {
	const tone = result.dryRun || result.added === 0 ? "neutral" : "success";
	return (
		<AdminNotice tone={tone}>
			<dl className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
				{importCounts(result).map((count) => (
					<div key={count.label}>
						<dt className="text-[12.5px] text-foreground/55">{count.label}</dt>
						<dd className="font-medium text-[22px] text-foreground tabular-nums">
							{count.value.toLocaleString("en-US")}
						</dd>
					</div>
				))}
			</dl>
			<p>{importSummary(result)}</p>
		</AdminNotice>
	);
}
