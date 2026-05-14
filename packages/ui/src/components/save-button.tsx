import { cn } from "../lib/utils";
import { Button } from "./button";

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
		<Button
			aria-label={saved ? "Remove from library" : "Save to library"}
			className={cn(
				"rounded",
				saved
					? "bg-[#F5C518]/15 text-[#F5C518] hover:bg-[#F5C518]/25"
					: "bg-foreground/8 text-foreground/60 hover:bg-foreground/15 hover:text-foreground",
				loading && "cursor-wait",
				className
			)}
			disabled={loading}
			onClick={onToggle}
			size="xs"
			type="button"
			variant="ghost"
		>
			<span>{saved ? "Saved" : "Save"}</span>
		</Button>
	);
}
