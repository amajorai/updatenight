"use client";

import {
	DEFAULT_INSIGHT_RANGE,
	INSIGHT_RANGES,
	type InsightRange,
	isInsightRange,
} from "@updatenight/types/account-insights";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { pillClass } from "@/src/components/gallery/gallery-classes";
import { insightRangeHref } from "@/src/lib/insight-paths";
import { RANGE_LABEL } from "@/src/lib/insight-text";

const RANGE_KEY = "un:insights:range";

/**
 * The range links. The range is in the address, so Back, a reload and a
 * shared link keep it; an address without one opens the last picked range.
 */
export function InsightsRange({
	basePath,
	range,
}: {
	basePath: string;
	range: InsightRange;
}) {
	const router = useRouter();
	const named = useSearchParams().has("range");

	useEffect(() => {
		try {
			if (named) {
				window.localStorage.setItem(RANGE_KEY, range);
				return;
			}
			const saved = window.localStorage.getItem(RANGE_KEY);
			if (isInsightRange(saved) && saved !== DEFAULT_INSIGHT_RANGE) {
				router.replace(insightRangeHref(basePath, saved), { scroll: false });
			}
		} catch {
			// storage is blocked: the address alone keeps the range
		}
	}, [basePath, named, range, router]);

	return (
		<nav aria-label="Range" className="flex flex-wrap gap-1.5">
			{INSIGHT_RANGES.map((option) => (
				<Link
					aria-current={option === range ? "page" : undefined}
					className={pillClass(
						option === range,
						"tabular-nums pointer-coarse:min-h-11"
					)}
					href={insightRangeHref(basePath, option)}
					key={option}
					scroll={false}
				>
					{RANGE_LABEL[option]}
				</Link>
			))}
		</nav>
	);
}
