import { cn } from "@updatenight/ui/lib/utils";
import { createContext, memo, useContext } from "react";

const ErrorRetryContext = createContext<(() => void) | undefined>(undefined);

/** Gives the chat's error messages a Retry button that runs this. */
export const ErrorRetryProvider = ErrorRetryContext.Provider;

export interface ErrorMessageProps {
	className?: string;
	message: string;
	title?: string;
}

export const ErrorMessage = memo(function ErrorMessage({
	title = "Something went wrong",
	message,
	className,
}: ErrorMessageProps) {
	const retry = useContext(ErrorRetryContext);
	return (
		<div className={cn("flex justify-start", className)}>
			<div className="rounded-[8px] border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-an-foreground text-sm">
				<div className="font-medium text-an-foreground">{title}</div>
				<div className="mt-0.5 text-an-foreground-muted">{message}</div>
				{retry ? (
					<button
						className="mt-2 inline-flex h-9 items-center rounded-full bg-an-foreground/10 px-3.5 font-medium text-[13px] text-an-foreground outline-none transition-colors hover:bg-an-foreground/15 focus-visible:ring-2 focus-visible:ring-ring"
						onClick={retry}
						type="button"
					>
						Retry
					</button>
				) : null}
			</div>
		</div>
	);
});
