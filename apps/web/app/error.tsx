"use client";

import { ErrorState } from "@/src/components/error-state";
import { PageShell } from "@/src/components/page-shell";
import { useErrorReport } from "@/src/components/trace/error-id";

export default function RouteError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	// Sent to the API with this id, which the screen shows to copy.
	const errorId = useErrorReport(error, "boundary");
	return (
		<PageShell>
			{/* Error boundaries cannot export metadata; React hoists this title. */}
			<title>Something went wrong | Update Night</title>
			<ErrorState
				description="This page could not load. The service may be busy or your connection dropped. Try again in a moment."
				errorId={errorId}
				onRetry={reset}
			/>
		</PageShell>
	);
}
