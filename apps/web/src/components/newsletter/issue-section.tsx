import { cn } from "@updatenight/ui/lib/utils";
import { type ReactNode, useId } from "react";

/** A part of an issue under a serif heading. */
export function IssueSection({
	children,
	className,
	title,
}: {
	children: ReactNode;
	className?: string;
	title: string;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className={cn("mt-16", className)}>
			<h2
				className="mb-6 font-display font-normal text-[32px] text-foreground leading-none tracking-[-0.01em] sm:text-[38px]"
				id={id}
			>
				{title}
			</h2>
			{children}
		</section>
	);
}
