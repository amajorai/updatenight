import { IconHeart, IconHeartFilled } from "@tabler/icons-react";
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
					? "text-red-500 hover:text-red-600"
					: "text-foreground/40 hover:text-red-500",
				loading && "cursor-wait",
				className
			)}
			disabled={loading}
			onClick={onToggle}
			size="icon-sm"
			type="button"
			variant="ghost"
		>
			{saved ? (
				<IconHeartFilled className="size-4" />
			) : (
				<IconHeart className="size-4" />
			)}
		</Button>
	);
}
