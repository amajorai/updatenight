"use client";

import { ErrorState } from "@/src/components/error-state";
import { PageShell } from "@/src/components/page-shell";

export default function RouteError({ reset }: { reset: () => void }) {
	return (
		<PageShell width="narrow">
			{/* Error boundaries cannot export metadata; React hoists this title. */}
			<title>Something went wrong | Update Night</title>
			<ErrorState
				description="This page could not load. The service may be busy or your connection dropped. Try again in a moment."
				onRetry={reset}
			/>
		</PageShell>
	);
}
