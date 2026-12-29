import "server-only";
import type { PostInsights } from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { cache, Suspense } from "react";
import { PANEL } from "@/src/components/gallery/gallery-classes";
import { postInsightsApiPath } from "@/src/lib/post-insights";
import { serverFetch } from "@/src/lib/server-api";
import { PostInsightsCard } from "./post-insights-card";

/** Once per request: the page draws the panel in two places. */
const load = cache(async (id: string): Promise<PostInsights | null> => {
	try {
		return await serverFetch<PostInsights>(postInsightsApiPath(id));
	} catch {
		return null;
	}
});

async function Loaded({ id }: { id: string }) {
	const insights = await load(id);
	return insights ? (
		<PostInsightsCard insights={insights} />
	) : (
		<p className={cn(PANEL, "text-[14px] text-foreground/55 sm:p-5")}>
			Could not load the insights. Reload the page to try again.
		</p>
	);
}

/**
 * The insights of a post, for a page its author opens. The post shows at
 * once and the numbers follow; the API refuses anyone but the author.
 */
export function PostInsightsPanel({ id }: { id: string }) {
	return (
		<Suspense
			fallback={
				<div
					aria-hidden="true"
					className={cn(PANEL, "h-[460px] animate-pulse")}
				/>
			}
		>
			<Loaded id={id} />
		</Suspense>
	);
}
