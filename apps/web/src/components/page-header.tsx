import { cn } from "@updatenight/ui/lib/utils";
import type { ReactNode } from "react";

// The serif draws smaller and lighter than Geist at one size, so its sizes
// are a step up, with looser tracking and a tighter line.
const TITLE_SERIF_START =
	"text-[40px] leading-none tracking-[-0.01em] sm:text-[52px]";
const TITLE_SERIF_CENTER =
	"text-[44px] leading-[0.98] tracking-[-0.02em] sm:text-[68px]";
const TITLE_SANS_START =
	"text-[30px] leading-[1.04] tracking-[-0.035em] sm:text-[40px]";
const TITLE_SANS_CENTER =
	"text-[36px] leading-[1.02] tracking-[-0.04em] sm:text-[56px]";

function titleSize(serif: boolean, centered: boolean): string {
	if (serif) {
		return centered ? TITLE_SERIF_CENTER : TITLE_SERIF_START;
	}
	return centered ? TITLE_SANS_CENTER : TITLE_SANS_START;
}

/**
 * The one page heading style: a title in the display serif, upright, with a
 * muted subtitle, an optional eyebrow above, breadcrumbs above that and
 * actions on the right. `align="center"` is the larger, centred heading of a
 * landing page such as pricing; its actions sit under the subtitle.
 *
 * `face="sans"` keeps the title in Geist: for the deals pages, whose display
 * face is their own and is kept for campaign names, discounts and prices.
 */
export function PageHeader({
	actions,
	align = "start",
	breadcrumbs,
	className,
	eyebrow,
	face = "serif",
	subtitle,
	title,
}: {
	actions?: ReactNode;
	align?: "center" | "start";
	breadcrumbs?: ReactNode;
	className?: string;
	eyebrow?: ReactNode;
	face?: "sans" | "serif";
	subtitle?: ReactNode;
	title: ReactNode;
}) {
	const centered = align === "center";
	const serif = face === "serif";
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
								"font-medium text-foreground/60 text-xs uppercase tracking-wider",
								centered ? "mb-5" : "mb-1"
							)}
						>
							{eyebrow}
						</p>
					)}
					<h1
						className={cn(
							"text-balance text-foreground",
							serif ? "font-display font-normal" : "font-medium",
							centered && "mx-auto max-w-3xl",
							titleSize(serif, centered)
						)}
					>
						{title}
					</h1>
					{subtitle && (
						<p
							className={cn(
								"max-w-xl text-pretty text-foreground/60 leading-relaxed",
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
							"flex max-w-full shrink-0 flex-wrap items-center gap-2",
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
