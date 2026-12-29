import { BookmarkIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./button";

interface SaveButtonProps {
	className?: string;
	loading?: boolean;
	/** What is saved, for the button's label: "Save Decepticon". */
	name: string;
	onToggle: () => void;
	saved: boolean;
}

export function SaveButton({
	saved,
	name,
	onToggle,
	loading,
	className,
}: SaveButtonProps) {
	return (
		<Button
			aria-label={saved ? `Remove ${name} from Saved` : `Save ${name}`}
			className={cn(
				"relative rounded pointer-coarse:after:absolute pointer-coarse:after:-inset-2",
				saved
					? "text-foreground"
					: "text-muted-foreground hover:text-foreground",
				loading && "cursor-wait",
				className
			)}
			disabled={loading}
			onClick={onToggle}
			size="icon-sm"
			type="button"
			variant="ghost"
		>
			<BookmarkIcon className="size-4" fill={saved ? "currentColor" : "none"} />
		</Button>
	);
}
