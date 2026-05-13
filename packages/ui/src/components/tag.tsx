import { cn } from "../lib/utils";

interface TagProps {
	className?: string;
	label: string;
	onClick?: () => void;
}

export function Tag({ label, className, onClick }: TagProps) {
	const base =
		"inline-flex items-center px-2 py-0.5 text-xs font-medium rounded bg-foreground/10 text-foreground/70";
	if (onClick) {
		return (
			<button
				className={cn(
					base,
					"transition-colors hover:bg-foreground/20",
					className
				)}
				onClick={onClick}
				type="button"
			>
				{label}
			</button>
		);
	}
	return <span className={cn(base, className)}>{label}</span>;
}
