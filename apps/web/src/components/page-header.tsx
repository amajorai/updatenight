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
			<h1 className="font-medium text-2xl tracking-tight text-foreground">
				{title}
			</h1>
			{subtitle && (
				<p className="font-medium text-2xl tracking-tight text-foreground/40">{subtitle}</p>
			)}
		</div>
	);
}
