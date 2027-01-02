"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { CloudOff, WifiOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ErrorId } from "@/src/components/trace/error-id";
import { useOnline } from "@/src/lib/offline/use-online";

/**
 * Shown when the API could not be reached. Never looks like an empty catalog:
 * it says what happened and offers a retry.
 */
export function ErrorState({
	description = "We could not load this page. Check your connection and try again.",
	errorId,
	onRetry,
	title = "Something went wrong",
}: {
	description?: string;
	/** The id an error screen reported its error with, shown to copy. */
	errorId?: string | null;
	/**
	 * Runs before the route is drawn again on the server. Returns true when it
	 * loads the whole page itself, so nothing is asked for twice.
	 */
	onRetry?: () => unknown;
	title?: string;
}) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();
	const online = useOnline();

	function retry() {
		startTransition(() => {
			if (onRetry?.() !== true) {
				router.refresh();
			}
		});
	}

	return (
		<div role="alert">
			<EmptyState
				action={
					<div className="flex flex-col items-center gap-3">
						<Button disabled={pending} onClick={retry} size="sm" type="button">
							{pending ? "Retrying…" : "Retry"}
						</Button>
						<ErrorId id={errorId} />
					</div>
				}
				description={
					online
						? description
						: "This needs a connection. It loads again when you are back online."
				}
				icon={
					online ? (
						<CloudOff aria-hidden="true" className="size-5" />
					) : (
						<WifiOff aria-hidden="true" className="size-5" />
					)
				}
				title={online ? title : "You're offline"}
			/>
		</div>
	);
}
