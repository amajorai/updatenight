"use client";

import type { ClientErrorSource } from "@updatenight/config/client-error";
import { cn } from "@updatenight/ui/lib/utils";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { useCopy } from "@/src/components/share/copy-link";
import { reportClientError } from "@/src/lib/trace/report-client-error";

/**
 * Reports the error a screen shows, once, and gives back the id it was sent
 * with (null until the report is made, after the screen is drawn).
 */
export function useErrorReport(
	error: unknown,
	source: ClientErrorSource
): string | null {
	const [errorId, setErrorId] = useState<string | null>(null);
	useEffect(() => {
		if (error) {
			setErrorId(reportClientError(error, source));
		}
	}, [error, source]);
	return errorId;
}

/**
 * The short "Error id" of an error screen with a Copy button, so a person
 * can paste it into a message to us and we can find the error in the logs.
 */
export function ErrorId({
	className,
	id,
}: {
	className?: string;
	id: string | null | undefined;
}) {
	const { copied, copy } = useCopy(id ?? "");
	if (!id) {
		return null;
	}
	return (
		<div
			className={cn(
				"flex items-center justify-center gap-2 text-[12.5px] text-foreground/55",
				className
			)}
		>
			<span>
				Error id{" "}
				<span className="select-all font-mono text-foreground/80">{id}</span>
			</span>
			<button
				aria-label={copied ? "Error id copied" : "Copy error id"}
				className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 font-medium text-foreground/70 transition-colors hover:bg-foreground/5 hover:text-foreground"
				onClick={copy}
				type="button"
			>
				{copied ? (
					<Check aria-hidden="true" className="size-3.5" />
				) : (
					<Copy aria-hidden="true" className="size-3.5" />
				)}
				{copied ? "Copied" : "Copy"}
			</button>
		</div>
	);
}
