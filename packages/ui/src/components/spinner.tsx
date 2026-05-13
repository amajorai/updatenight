import { IconLoader } from "@tabler/icons-react";
import { cn } from "@updatenight/ui/lib/utils";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
	return (
		<IconLoader
			aria-label="Loading"
			className={cn("size-4 animate-spin", className)}
			role="status"
			{...props}
		/>
	);
}

export { Spinner };
