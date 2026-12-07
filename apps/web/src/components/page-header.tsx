import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * The one page heading style: a title in the site's sans with a muted subtitle,
 * an optional eyebrow above, breadcrumbs above that and actions on the right.
 * `align="center"` is the larger, centred heading of a landing page such as
 * pricing; its actions sit under the subtitle.
 */
export function PageHeader({
	actions,
	align = "start",
	breadcrumbs,
	className,
	eyebrow,
	subtitle,
	title,
}: {
	actions?: ReactNode;
	align?: "center" | "start";
	breadcrumbs?: ReactNode;
	className?: string;
	eyebrow?: ReactNode;
	subtitle?: ReactNode;
	title: ReactNode;
}) {
	const centered = align === "center";
	return (
		<div className={cn(centered && "text-center", className)}>
			{breadcrumbs && <div className="mb-3">{breadcrumbs}</div>}
			<div
				className={cn(
					"flex gap-x-6",
					centered
						? "flex-col items-center gap-y-6"
						: "flex-wrap items-start justify-between gap-y-3"
				)}
			>
				<div className="min-w-0">
					{eyebrow && (
						<p
							className={cn(
								"font-medium text-foreground/45 text-xs uppercase tracking-wider",
								centered ? "mb-5" : "mb-1"
							)}
						>
							{eyebrow}
						</p>
					)}
					<h1
						className={cn(
							"text-balance font-medium text-foreground",
							centered
								? "mx-auto max-w-3xl text-[36px] leading-[1.02] tracking-[-0.04em] sm:text-[56px]"
								: "text-[30px] leading-[1.04] tracking-[-0.035em] sm:text-[40px]"
						)}
					>
						{title}
					</h1>
					{subtitle && (
						<p
							className={cn(
								"max-w-xl text-foreground/55 leading-relaxed",
								centered
									? "mx-auto mt-5 text-[15px] sm:text-base"
									: "mt-3 text-[15px]"
							)}
						>
							{subtitle}
						</p>
					)}
				</div>
				{actions && (
					<div
						className={cn(
							"flex shrink-0 flex-wrap items-center gap-2",
							centered && "justify-center"
						)}
					>
						{actions}
					</div>
				)}
			</div>
		</div>
	);
}
