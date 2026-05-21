export function PageHeader({
	title,
	subtitle,
	className,
}: {
	title: string;
	subtitle?: string;
	className?: string;
}) {
	return (
		<div className={className}>
			<h1 className="font-medium text-foreground text-lg tracking-tight">
				{title}
			</h1>
			{subtitle && (
				<p className="font-medium text-foreground/40 text-lg tracking-tight">
					{subtitle}
				</p>
			)}
		</div>
	);
}
