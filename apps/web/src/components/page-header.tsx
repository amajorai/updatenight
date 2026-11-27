import type { ReactNode } from "react";

/**
 * The one page heading style: a medium `text-lg` title with a muted subtitle,
 * an optional eyebrow above, breadcrumbs above that and actions on the right.
 */
export function PageHeader({
	actions,
	breadcrumbs,
	className,
	eyebrow,
	subtitle,
	title,
}: {
	actions?: ReactNode;
	breadcrumbs?: ReactNode;
	className?: string;
	eyebrow?: ReactNode;
	subtitle?: ReactNode;
	title: ReactNode;
}) {
	return (
		<div className={className}>
			{breadcrumbs && <div className="mb-3">{breadcrumbs}</div>}
			<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
				<div className="min-w-0">
					{eyebrow && (
						<p className="mb-1 font-medium text-foreground/45 text-xs uppercase tracking-wider">
							{eyebrow}
						</p>
					)}
					<h1 className="font-medium text-foreground text-lg tracking-tight">
						{title}
					</h1>
					{subtitle && (
						<p className="font-medium text-foreground/45 text-lg tracking-tight">
							{subtitle}
						</p>
					)}
				</div>
				{actions && (
					<div className="flex shrink-0 flex-wrap items-center gap-2">
						{actions}
					</div>
				)}
			</div>
		</div>
	);
}
