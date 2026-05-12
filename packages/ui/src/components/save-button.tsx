import { cn } from "../lib/utils";

interface SaveButtonProps {
	className?: string;
	loading?: boolean;
	onToggle: () => void;
	saved: boolean;
}

export function SaveButton({
	saved,
	onToggle,
	loading,
	className,
}: SaveButtonProps) {
	return (
		<button
			aria-label={saved ? "Remove from library" : "Save to library"}
			className={cn(
				"inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium text-xs transition-colors",
				saved
					? "bg-[#F5C518]/15 text-[#F5C518] hover:bg-[#F5C518]/25"
					: "bg-white/8 text-white/60 hover:bg-white/15 hover:text-white",
				loading && "cursor-wait opacity-50",
				className
			)}
			disabled={loading}
			onClick={onToggle}
			type="button"
		>
			<span>{saved ? "Saved" : "Save"}</span>
		</button>
	);
}
