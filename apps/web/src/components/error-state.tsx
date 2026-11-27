"use client";

import { Button } from "@updatenight/ui/components/button";
import { EmptyState } from "@updatenight/ui/components/empty";
import { CloudOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/**
 * Shown when the API could not be reached. Never looks like an empty catalog:
 * it says what happened and offers a retry.
 */
export function ErrorState({
	description = "We could not load this page. Check your connection and try again.",
	onRetry,
	title = "Something went wrong",
}: {
	description?: string;
	/** Defaults to re-rendering the route on the server. */
	onRetry?: () => void;
	title?: string;
}) {
	const router = useRouter();
	const [pending, startTransition] = useTransition();

	function retry() {
		startTransition(() => {
			if (onRetry) {
				onRetry();
			}
			router.refresh();
		});
	}

	return (
		<div role="alert">
			<EmptyState
				action={
					<Button disabled={pending} onClick={retry} size="sm" type="button">
						{pending ? "Retrying…" : "Retry"}
					</Button>
				}
				description={description}
				icon={<CloudOff aria-hidden="true" className="size-5" />}
				title={title}
			/>
		</div>
	);
}
