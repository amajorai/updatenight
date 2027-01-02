"use client";

import { LoadingAgain, useCutPage } from "@/src/components/cut-page";
import { ErrorState } from "@/src/components/error-state";
import { useErrorReport } from "@/src/components/trace/error-id";

/** Stands at the place of the numbers, so the list of posts stays open. */
export default function InsightsError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	const errorId = useErrorReport(error, "boundary");
	const { loadingAgain, retry } = useCutPage(error, reset);
	if (loadingAgain) {
		return <LoadingAgain />;
	}
	return (
		<>
			{/* Error boundaries cannot export metadata; React hoists this title. */}
			<title>Something went wrong | Update Night</title>
			<ErrorState
				description="Your insights could not load. The service may be busy or your connection dropped. Try again in a moment."
				errorId={errorId}
				onRetry={retry}
			/>
		</>
	);
}
